variable "tenancy_ocid" {
  description = "OCID del tenancy OCI."
  type        = string
  sensitive   = true
}

variable "user_ocid" {
  description = "OCID del usuario OCI."
  type        = string
  sensitive   = true
}

variable "fingerprint" {
  description = "Huella de la clave API OCI."
  type        = string
  sensitive   = true
}

variable "private_key" {
  description = "Contenido PEM de la clave privada API OCI."
  type        = string
  sensitive   = true
  default     = ""
}

variable "private_key_path" {
  description = "Ruta a la clave privada OCI (alternativa al contenido PEM)."
  type        = string
  default     = ""
}

variable "region" {
  description = "Región OCI, por ejemplo us-ashburn-1."
  type        = string
}

variable "compartment_ocid" {
  description = "OCID del compartment donde crear la VCN."
  type        = string
}

variable "project_name" {
  description = "Prefijo para los recursos creados."
  type        = string
  default     = "atipax"
}

variable "vcn_cidr" {
  description = "Bloque IPv4 de la VCN."
  type        = string
  default     = "10.0.0.0/16"
}

variable "subnet_cidr" {
  description = "Bloque IPv4 de la subred pública."
  type        = string
  default     = "10.0.1.0/24"
}

variable "admin_cidr" {
  description = "CIDR público autorizado para SSH, por ejemplo 203.0.113.10/32. Mantener vacío para no abrir SSH."
  type        = string
  default     = ""
}

variable "deploy_instance" {
  description = "Crear una VM Ubuntu y desplegar la imagen Docker de Atipax."
  type        = bool
  default     = true
}

variable "instance_shape" {
  description = "Shape compatible con la región y elegibilidad Always Free de la cuenta."
  type        = string
  default     = "VM.Standard.E2.1.Micro"
}

variable "instance_ocpus" {
  description = "OCPUs para shapes flexibles, por ejemplo VM.Standard.A1.Flex."
  type        = number
  default     = 1
}

variable "instance_memory_gbs" {
  description = "Memoria en GB para shapes flexibles."
  type        = number
  default     = 6
}

variable "ssh_public_key" {
  description = "Clave SSH pública que se instalará en ubuntu."
  type        = string
  default     = ""
}

variable "docker_image" {
  description = "Imagen Docker pública para desplegar."
  type        = string
  default     = "t3blancofernande/atipax-cafeteria:latest"
}

variable "demo_tunnel" {
  description = "Publicar una URL temporal de Cloudflare para la presentación."
  type        = bool
  default     = false
}
