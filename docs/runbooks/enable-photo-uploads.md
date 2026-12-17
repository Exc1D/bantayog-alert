# Enable photo uploads and data exports on a project

Citizens and responders upload photos with a short-lived signed URL from
`requestUploadUrl`; the browser then `PUT`s the photo straight to Cloud
Storage. Citizens download their data export the same way (`GET`). Three
things must be true on each project, and a fresh project has none of them:

| Needed                                                      | Without it                                                           |
| ----------------------------------------------------------- | -------------------------------------------------------------------- |
| Functions sign URLs for the **default** bucket              | Photos go nowhere (fixed in code: `getDefaultBucketName()`)          |
| Runtime account can sign (`iamcredentials` + Token Creator) | `requestUploadUrl` / `requestDataExport` fail with `internal`        |
| Bucket CORS allows the app origins                          | The browser blocks the `PUT`; the report sends, its photo never does |

The last two are applied by a person with project IAM rights. Run on staging
first, check, then prod.

## 1. Set the project

```bash
PROJECT=bantayogalert-staging   # or bantayog-alert for prod
PN=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
SA="${PN}-compute@developer.gserviceaccount.com"
```

`SA` is the account 2nd-gen functions run as. Confirm it on any deployed
function:

```bash
gcloud functions describe requestUploadUrl --region=asia-southeast1 --project="$PROJECT" \
  --format='value(serviceConfig.serviceAccountEmail)'
```

If that prints a different account, use it as `SA` instead.

## 2. Allow signing

With Terraform (`infra/terraform`, `modules/iam` and `modules/firebase-project`):

```bash
terraform plan -var-file=envs/staging/terraform.tfvars
```

The plan should add `iamcredentials.googleapis.com` and
`functions_runtime_sign_blob`. Or apply just those two by hand:

```bash
gcloud services enable iamcredentials.googleapis.com --project="$PROJECT"
gcloud iam service-accounts add-iam-policy-binding "$SA" --project="$PROJECT" \
  --member="serviceAccount:$SA" --role=roles/iam.serviceAccountTokenCreator
```

The binding is on the account itself, so it can sign only as itself.

## 3. Set bucket CORS

```bash
# The default bucket ends in .firebasestorage.app (newer projects) or .appspot.com.
gcloud storage buckets list --project="$PROJECT" --format='value(name)' \
  | grep -E '\.(firebasestorage\.app|appspot\.com)$'
BUCKET=bantayogalert-staging.firebasestorage.app   # paste the name printed above
gcloud storage buckets update "gs://$BUCKET" --cors-file=infra/firebase/storage-cors.json
gcloud storage buckets describe "gs://$BUCKET" --format='default(cors_config)'
```

`infra/firebase/storage-cors.json` lists the citizen and responder hosting
origins for every environment. When a hosting site is added or renamed, update
it together with `functions/src/domains/shared/callable-config.ts`.

## 4. Check

1. In the citizen app on this project, send a report with a photo.
2. In the admin desktop, the report shows the photo within a minute.
3. In Firestore, `pending_media/{uploadId}` has a `reportId`.
4. In the citizen app's Settings, the data download saves a JSON file.

If the photo never arrives, the logs name the step:

```bash
gcloud logging read 'resource.labels.service_name=("requestuploadurl" OR "onmediafinalize")' \
  --project="$PROJECT" --freshness=15m --limit=20
```

- `requestUploadUrl failed: ... signBlob` / `iam.serviceAccounts.signBlob`: step 2 is missing.
- No error there, but the browser console shows a CORS error: step 3 is missing.

## Rollback

```bash
gcloud storage buckets update "gs://$BUCKET" --clear-cors
gcloud iam service-accounts remove-iam-policy-binding "$SA" --project="$PROJECT" \
  --member="serviceAccount:$SA" --role=roles/iam.serviceAccountTokenCreator
```

Either one turns photo uploads and data exports off again. Reports still send;
their photos wait in the citizen outbox and retry.
