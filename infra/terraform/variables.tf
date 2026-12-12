variable "region" {
  type    = string
  default = "ap-south-1"
}

variable "project" {
  type    = string
  default = "collab-workspace"
}

variable "environment" {
  type    = string
  default = "dev"
}

variable "vpc_cidr" {
  type    = string
  default = "10.0.0.0/16"
}

variable "single_nat" {
  description = "One shared NAT gateway (cheap) instead of one per AZ (HA)."
  type        = bool
  default     = true
}

# ---- Images ----
variable "api_image_tag" {
  type    = string
  default = "latest"
}

variable "web_image_tag" {
  type    = string
  default = "latest"
}

variable "ecr_keep_images" {
  type    = number
  default = 10
}

# ---- Database ----
variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "db_allocated_storage" {
  type    = number
  default = 20
}

variable "db_name" {
  type    = string
  default = "collab"
}

variable "db_username" {
  type    = string
  default = "collab"
}

variable "multi_az" {
  type    = bool
  default = false
}

variable "db_backup_retention_days" {
  type    = number
  default = 7
}

variable "deletion_protection" {
  description = "Protects RDS from deletion and keeps a final snapshot. Enable for real environments."
  type        = bool
  default     = false
}

variable "secret_recovery_days" {
  description = "Secrets Manager recovery window. 0 = delete immediately (lets destroy/apply cycles work)."
  type        = number
  default     = 0
}

# ---- Cache ----
variable "redis_node_type" {
  type    = string
  default = "cache.t4g.micro"
}

# ---- ECS ----
variable "api_cpu" {
  type    = number
  default = 256
}

variable "api_memory" {
  type    = number
  default = 512
}

variable "web_cpu" {
  type    = number
  default = 256
}

variable "web_memory" {
  type    = number
  default = 512
}

variable "api_min_count" {
  type    = number
  default = 1
}

variable "api_max_count" {
  type    = number
  default = 4
}

variable "web_min_count" {
  type    = number
  default = 1
}

variable "web_max_count" {
  type    = number
  default = 4
}

variable "cpu_target_percent" {
  type    = number
  default = 60
}

variable "log_retention_days" {
  type    = number
  default = 14
}

# ---- Edge / TLS ----
variable "certificate_arn" {
  description = "ACM certificate ARN in the same region. Non-empty enables HTTPS + HTTP->HTTPS redirect."
  type        = string
  default     = ""
}

variable "alb_idle_timeout" {
  description = "Seconds. High value keeps idle WebSocket sessions open."
  type        = number
  default     = 3600
}

variable "alb_deletion_protection" {
  type    = bool
  default = false
}

# ---- Monitoring ----
variable "alarm_email" {
  description = "Email subscribed to the alarm SNS topic (must confirm the subscription). Empty = none."
  type        = string
  default     = ""
}

# ---- GitHub OIDC ----
variable "github_repo" {
  description = "owner/repo allowed to assume the deploy role."
  type        = string
  default     = "OWNER/collab-workspace"
}

variable "github_environment" {
  description = "GitHub environment name used by the deploy job (part of the OIDC subject)."
  type        = string
  default     = "production"
}

variable "create_github_oidc_provider" {
  description = "Set false if the account already has the GitHub OIDC provider (only one allowed)."
  type        = bool
  default     = true
}
