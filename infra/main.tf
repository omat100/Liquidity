data "aws_caller_identity" "current" {}

data "aws_instance" "server" {
  instance_id = var.instance_id
}

data "aws_subnet" "server" {
  id = data.aws_instance.server.subnet_id
}

locals {
  account_id = data.aws_caller_identity.current.account_id
  services   = toset(["cpp", "rust", "flask"])
  # created by hand, see README.md
  parameter_prefix = "/markettwin"
}

# ---------- images ----------

resource "aws_ecr_repository" "service" {
  for_each             = local.services
  name                 = "markettwin/${each.key}"
  image_tag_mutability = "IMMUTABLE"
}

# enough to roll back, little enough to stay cheap
resource "aws_ecr_lifecycle_policy" "service" {
  for_each   = aws_ecr_repository.service
  repository = each.value.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep the last 4 images"
      selection = {
        tagStatus   = "any"
        countType   = "imageCountMoreThan"
        countNumber = 4
      }
      action = { type = "expire" }
    }]
  })
}

# ---------- only CloudFront reaches the server ----------

data "aws_ec2_managed_prefix_list" "cloudfront" {
  name = "com.amazonaws.global.cloudfront.origin-facing"
}

# Attached to the server by hand during the rollout. It gets its own group since
# the CloudFront list alone nearly fills a group's rule limit.
resource "aws_security_group" "cloudfront" {
  name        = "markettwin-from-cloudfront"
  description = "HTTP from CloudFront only"
  vpc_id      = data.aws_subnet.server.vpc_id
}

resource "aws_vpc_security_group_ingress_rule" "cloudfront" {
  security_group_id = aws_security_group.cloudfront.id
  prefix_list_id    = data.aws_ec2_managed_prefix_list.cloudfront.id
  ip_protocol       = "tcp"
  from_port         = 80
  to_port           = 80
}
