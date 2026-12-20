output "site_url" {
  value = "https://${aws_cloudfront_distribution.main.domain_name}"
}

output "cloudfront_security_group_id" {
  value = aws_security_group.cloudfront.id
}

output "instance_profile" {
  value = aws_iam_instance_profile.server.name
}

output "github_variables" {
  description = "Add these under Settings > Secrets and variables > Actions > Variables."
  value = {
    AWS_REGION          = var.region
    AWS_DEPLOY_ROLE_ARN = aws_iam_role.deploy.arn
    INSTANCE_ID         = var.instance_id
    SITE_BUCKET         = aws_s3_bucket.site.bucket
    CLOUDFRONT_ID       = aws_cloudfront_distribution.main.id
    CLOUDFRONT_DOMAIN   = aws_cloudfront_distribution.main.domain_name
  }
}
