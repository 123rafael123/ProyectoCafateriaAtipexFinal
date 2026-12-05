variable "domain" {
  type    = string
  default = ""
}

variable "cloudflare_zone_id" {
  type    = string
  default = ""
}

resource "cloudflare_dns_record" "atipax" {
  count   = var.deploy_instance && var.domain != "" ? 1 : 0
  zone_id = var.cloudflare_zone_id
  name    = var.domain
  type    = "A"
  content = oci_core_instance.web[0].public_ip
  ttl     = 300
  proxied = false
}
