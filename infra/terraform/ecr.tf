locals {
  ecr_repos = toset(["api", "web"])
}

resource "aws_ecr_repository" "app" {
  for_each             = local.ecr_repos
  name                 = "${var.project}/${each.key}"
  image_tag_mutability = "MUTABLE" # the :latest convenience tag is moved on each deploy
  force_delete         = !var.deletion_protection

  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = "AES256"
  }
}

resource "aws_ecr_lifecycle_policy" "app" {
  for_each   = aws_ecr_repository.app
  repository = each.value.name

  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep the last ${var.ecr_keep_images} images"
      selection = {
        tagStatus   = "any"
        countType   = "imageCountMoreThan"
        countNumber = var.ecr_keep_images
      }
      action = { type = "expire" }
    }]
  })
}
