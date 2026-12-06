output "vcn_id" {
  description = "OCID de la VCN creada."
  value       = oci_core_vcn.main.id
}

output "vcn_cidr" {
  description = "CIDR de la VCN."
  value       = oci_core_vcn.main.cidr_blocks[0]
}

output "public_subnet_id" {
  description = "OCID de la subred pública creada."
  value       = oci_core_subnet.public.id
}

output "internet_gateway_id" {
  description = "OCID del Internet Gateway."
  value       = oci_core_internet_gateway.main.id
}

output "instance_public_ip" {
  description = "IP pública de la VM si se solicitó su creación."
  value       = var.deploy_instance ? oci_core_instance.web[0].public_ip : null
}

output "instance_vnc_connection" {
  description = "Comando SSH que abre el túnel a la consola VNC de OCI."
  value       = one(oci_core_instance_console_connection.web[*].vnc_connection_string)
}

output "instance_id" {
  description = "OCID de la VM si se solicitó su creación."
  value       = var.deploy_instance ? oci_core_instance.web[0].id : null
}
