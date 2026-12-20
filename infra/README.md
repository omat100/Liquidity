# MarketTwin on AWS

```text
Browser ── HTTPS/WSS ──> CloudFront
                           ├─ /api/*  /sessions*  /engine ──> EC2: Caddy ──> Flask / Rust / C++
                           └─ everything else ──────────────> S3 (frontend and 3D models)

Push to `infrastructure` ──> GitHub Actions ──> ECR images, EC2 update, S3 upload
```

| Service | What it does here |
|---|---|
| EC2 | Runs the containers. This is the existing server, Terraform only reads it. |
| CloudFront | HTTPS without a domain of our own, and caching for the 3D models. |
| S3 | Holds the built frontend, and the Terraform state in a second bucket. |
| ECR | Holds the Docker images, so the server never compiles anything. |
| Systems Manager | Runs deploys without SSH and stores the secrets. |
| CloudWatch, SNS | Logs for 7 days, and mails when the server is down or busy. |
| IAM | The server and GitHub each get a role with only what they need. No stored keys. |
| Budgets | A mail before the month gets expensive. |

Rust keeps rooms and engines in its own memory, so there can only be one server. **Every deploy or restart ends the rooms that are open.**

## With only the SSH key

This is what runs today. The `.pem` key opens the server and nothing else in AWS, so there is no CloudFront, S3, ECR, alarm or automatic deploy. HTTPS comes from Caddy, with a free certificate for the server's IP address.

Push to `infrastructure`, wait for the **Server images** workflow if the backend changed, then run:

```bash
infra/ssh/deploy.sh 3.6.189.106 ~/Downloads/liquidity.pem
```

This ends open rooms. If the new version doesn't answer, the server goes back to the one before. To go back by hand, on the server:

```bash
bash ~/markettwin/releases/<commit>/switch.sh <commit>    # an earlier release
cd ~/Liquidity && docker compose up -d --no-build         # the setup before all this
```

- The secrets stay in `~/Liquidity/.env` on the server. Don't delete that folder.
- Never commit the key or add it to GitHub.
- Ports 80 and 443 have to stay open, also for renewing the certificate. It lasts about 6 days.
- The address has to be an Elastic IP, or it changes when the server is stopped.
- Browsers save parks per address, so parks saved on `http://` don't show up on `https://`.

The rest of this page needs an administrator of the AWS account. Run steps 1 to 8 to move to the full setup.

## Set up once

You need Terraform 1.11 or newer and the AWS CLI, logged in as someone who may create these resources. Run everything from `infra/` in Bash.

### 1. Fill in the settings

```bash
cp terraform.tfvars.example terraform.tfvars
cp backend.hcl.example backend.hcl
export AWS_REGION=ap-south-1        # the server's region
export INSTANCE_ID=i-...            # the server's id
```

Edit both files. Git ignores them.

The server needs an **Elastic IP**. Without one its address changes when it is stopped, and CloudFront loses it.

### 2. Create the bucket for the Terraform state

```bash
BUCKET=markettwin-tfstate-$(aws sts get-caller-identity --query Account --output text)
aws s3 mb "s3://$BUCKET" --region "$AWS_REGION"
aws s3api put-bucket-versioning --bucket "$BUCKET" --versioning-configuration Status=Enabled
aws s3api put-public-access-block --bucket "$BUCKET" --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
```

Put the bucket name in `backend.hcl`.

### 3. Store the secrets

Use the values from the server's current `.env`. These commands ask for the value, so it stays out of your shell history.

```bash
secret() { read -rsp "$1: " value && echo && aws ssm put-parameter --region "$AWS_REGION" \
  --type SecureString --overwrite --name "/markettwin/$1" --value "$value"; unset value; }
secret db-uri
secret jwt-secret-key

aws ssm put-parameter --region "$AWS_REGION" --type SecureString --name /markettwin/origin-secret --value "$(openssl rand -hex 32)"
aws ssm put-parameter --region "$AWS_REGION" --type String --name /markettwin/origin-mode --value transition
```

`db-uri` and `jwt-secret-key` never reach Terraform. `origin-secret` does end up in the Terraform state, since CloudFront has to know it. Keep the state bucket private.

### 4. Create everything

```bash
terraform init -backend-config=backend.hcl
terraform plan -out markettwin.tfplan
terraform apply markettwin.tfplan
```

Read the plan first: it should only **add** things, and never change or destroy the EC2 server. If it says the GitHub OIDC provider already exists, run this and plan again:

```bash
terraform import aws_iam_openid_connect_provider.github \
  "arn:aws:iam::$(aws sts get-caller-identity --query Account --output text):oidc-provider/token.actions.githubusercontent.com"
```

Then confirm the mail from AWS Notifications, or no alarm will reach you.

### 5. Connect the server

```bash
aws ec2 associate-iam-instance-profile --region "$AWS_REGION" --instance-id "$INSTANCE_ID" \
  --iam-instance-profile "Name=$(terraform output -raw instance_profile)"
```

If the server already has a role, check what uses it before replacing it.

On the server, over SSH:

```bash
sudo snap install aws-cli --classic
sudo snap restart amazon-ssm-agent
docker compose version
```

After a few minutes this should print `Online`:

```bash
aws ssm describe-instance-information --region "$AWS_REGION" \
  --query "InstanceInformationList[?InstanceId=='$INSTANCE_ID'].PingStatus" --output text
```

### 6. Connect GitHub

```bash
terraform output github_variables
```

Add each one on GitHub under **Settings > Secrets and variables > Actions > Variables**. They aren't secret. Deploys stay off until `AWS_DEPLOY_ROLE_ARN` is there.

**Anyone who can push to `infrastructure` can now run commands on the server**, so protect that branch.

### 7. Deploy and test

Push to `infrastructure` and watch the Actions tab. Then open the `site_url` output and test:

- log in, run a simulation, and open a park with a second player
- chat, also after the chat has been quiet for 15 minutes
- both copy buttons

The old `http://` address still works at this point, with the frontend in `~/Liquidity/frontend/build`. The `https://` address of the SSH setup stops here: CloudFront takes over HTTPS.

### 8. Close the old address

Only when step 7 works:

```bash
aws ssm put-parameter --region "$AWS_REGION" --type String --overwrite --name /markettwin/origin-mode --value locked
```

Rerun the last deploy from the Actions tab. The server now only answers CloudFront.

Then in the EC2 console, add the security group `markettwin-from-cloudfront` to the server, **next to** its current one. Check that the site still works, and remove the rules for ports 80 and 443 from the current group. Keep SSH limited to your own address, or close it and use Session Manager.

## Every day

**Deploy:** push to `infrastructure`. If the new version doesn't answer, the server goes back to the previous one and the frontend isn't touched.

**Roll back:** revert the commit and push. This also brings back the matching frontend. If that takes too long, run `sudo bash /opt/markettwin/releases/<commit>/deploy.sh <commit>` on the server with the full commit id. ECR keeps the last 4 images.

**Change a secret:** store it again as in step 3 and rerun the last deploy. For `origin-secret`, run `terraform apply` as well. The site refuses requests until both are done.

**Read logs:**

```bash
aws logs tail /markettwin/rust --region "$AWS_REGION" --follow     # or flask, cpp, caddy
```

**Open a shell on the server without SSH:** `aws ssm start-session --target "$INSTANCE_ID"` (needs the Session Manager plugin).

## Costs

Nothing here has a fixed hourly price beyond the EC2 server, its disk and its public IP. S3 and ECR storage, CloudFront traffic and logs are paid by use. Look up the current prices and what your free tier covers. The budget covers the whole account, and only sends a mail: it doesn't stop anything.

## Not covered yet

- CloudFront talks to the server over HTTP. Encrypting that part too needs a domain of our own.
- There is no backup of the server's disk. Accounts live in MongoDB, so check the backups there.

## Remove it

Make the server reachable without CloudFront first, if it should stay up. Then empty the site bucket and the ECR repositories, take the security group and the role off the server, and run `terraform destroy`. The EC2 server, the state bucket and the `/markettwin/` parameters stay, delete those by hand.
