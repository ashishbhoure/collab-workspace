terraform {
  required_version = ">= 1.6"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  # Remote state (recommended for anything shared). First apply ./bootstrap to
  # create the bucket + lock table, then uncomment and run `terraform init -migrate-state`.
  #
  # backend "s3" {
  #   bucket         = "collab-workspace-tfstate-<account-id>"
  #   key            = "collab-workspace/dev/terraform.tfstate"
  #   region         = "ap-south-1"
  #   dynamodb_table = "collab-workspace-tflock"
  #   encrypt        = true
  # }
}

provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = var.project
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}
