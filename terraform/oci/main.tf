data "oci_core_services" "all" {}

data "oci_identity_availability_domains" "ads" {
  compartment_id = var.tenancy_ocid
}

data "oci_core_images" "ubuntu" {
  count                    = var.deploy_instance ? 1 : 0
  compartment_id           = var.compartment_ocid
  operating_system         = "Canonical Ubuntu"
  operating_system_version = "24.04"
  shape                    = var.instance_shape
  sort_by                  = "TIMECREATED"
  sort_order               = "DESC"
}

locals {
  common_tags = {
    "Project"   = var.project_name
    "ManagedBy" = "Terraform"
  }
}

resource "oci_core_vcn" "main" {
  compartment_id = var.compartment_ocid
  display_name   = "${var.project_name}-vcn"
  dns_label      = "atipaxvcn"
  cidr_blocks    = [var.vcn_cidr]
  freeform_tags  = local.common_tags
}

resource "oci_core_internet_gateway" "main" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.main.id
  display_name   = "${var.project_name}-internet-gateway"
  enabled        = true
  freeform_tags  = local.common_tags
}

resource "oci_core_route_table" "public" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.main.id
  display_name   = "${var.project_name}-public-routes"

  route_rules {
    destination       = "0.0.0.0/0"
    destination_type  = "CIDR_BLOCK"
    network_entity_id = oci_core_internet_gateway.main.id
  }

  freeform_tags = local.common_tags
}

resource "oci_core_security_list" "public" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.main.id
  display_name   = "${var.project_name}-public-security"

  egress_security_rules {
    destination = "0.0.0.0/0"
    protocol    = "all"
    stateless   = false
  }

  ingress_security_rules {
    source    = "0.0.0.0/0"
    protocol  = "6"
    stateless = false
    tcp_options {
      min = 80
      max = 80
    }
  }

  ingress_security_rules {
    source    = "0.0.0.0/0"
    protocol  = "6"
    stateless = false
    tcp_options {
      min = 443
      max = 443
    }
  }

  dynamic "ingress_security_rules" {
    for_each = var.admin_cidr == "" ? [] : [var.admin_cidr]
    content {
      source    = ingress_security_rules.value
      protocol  = "6"
      stateless = false
      tcp_options {
        min = 22
        max = 22
      }
    }
  }

  freeform_tags = local.common_tags
}

resource "oci_core_subnet" "public" {
  compartment_id             = var.compartment_ocid
  vcn_id                     = oci_core_vcn.main.id
  display_name               = "${var.project_name}-public-subnet"
  cidr_block                 = var.subnet_cidr
  dns_label                  = "public"
  route_table_id             = oci_core_route_table.public.id
  security_list_ids          = [oci_core_security_list.public.id]
  prohibit_public_ip_on_vnic = false
  freeform_tags              = local.common_tags
}

resource "oci_core_instance" "web" {
  count               = var.deploy_instance ? 1 : 0
  compartment_id      = var.compartment_ocid
  availability_domain = data.oci_identity_availability_domains.ads.availability_domains[0].name
  display_name        = "${var.project_name}-web"
  shape               = var.instance_shape
  freeform_tags       = local.common_tags

  dynamic "shape_config" {
    for_each = can(regex("Flex$", var.instance_shape)) ? [1] : []
    content {
      ocpus         = var.instance_ocpus
      memory_in_gbs = var.instance_memory_gbs
    }
  }

  create_vnic_details {
    subnet_id        = oci_core_subnet.public.id
    assign_public_ip = true
    display_name     = "${var.project_name}-web-vnic"
  }

  source_details {
    source_type = "image"
    source_id   = data.oci_core_images.ubuntu[0].images[0].id
  }

  lifecycle {
    replace_triggered_by = [terraform_data.release]
  }

  metadata = {
    ssh_authorized_keys = var.ssh_public_key
    user_data = base64encode(templatefile("${path.module}/cloud-init.yaml.tftpl", {
      playbook      = filebase64("${path.module}/ansible/atipax.yml")
      bootstrap     = filebase64("${path.module}/ansible/deploy.sh")
      configuration = base64encode(jsonencode({ docker_image = var.docker_image, domain = var.domain, admin_cidr = var.admin_cidr, demo_tunnel = var.demo_tunnel }))
    }))
  }
}
resource "terraform_data" "release" {
  triggers_replace = {
    image       = var.docker_image
    bootstrap   = filesha256("${path.module}/ansible/deploy.sh")
    playbook    = filesha256("${path.module}/ansible/atipax.yml")
    domain      = var.domain
    demo_tunnel = var.demo_tunnel
  }
}

resource "oci_core_subnet" "private" {
  compartment_id             = var.compartment_ocid
  vcn_id                     = oci_core_vcn.main.id
  display_name               = "${var.project_name}-private-subnet"
  cidr_block                 = var.private_subnet_cidr
  prohibit_public_ip_on_vnic = true
  freeform_tags              = local.common_tags
}

variable "private_subnet_cidr" {
  type    = string
  default = "10.0.2.0/24"
}

resource "oci_core_instance_console_connection" "web" {
  count       = var.deploy_instance && trimspace(var.ssh_public_key) != "" ? 1 : 0
  instance_id = oci_core_instance.web[0].id
  public_key  = var.ssh_public_key
}
