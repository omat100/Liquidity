variable "region" {
  description = "Region the EC2 server runs in."
  type        = string
}

variable "instance_id" {
  description = "The existing EC2 server. Terraform only reads it."
  type        = string
}

variable "alert_email" {
  description = "Gets the alarms and the budget warnings."
  type        = string
}

variable "monthly_budget_usd" {
  description = "Budget for the whole AWS account. It warns, it doesn't stop anything."
  type        = number
  default     = 15
}

variable "github_repo" {
  type    = string
  default = "omat100/Liquidity"
}

variable "deploy_branch" {
  description = "The only branch that may deploy."
  type        = string
  default     = "infrastructure"
}
