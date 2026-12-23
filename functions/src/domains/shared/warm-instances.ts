const STAGING_PROJECT_ID = 'bantayogalert-stg'

/**
 * Returns how many idle instances a function keeps warm on this project.
 *
 * Warm instances are billed around the clock even with no traffic, so staging
 * keeps none and accepts cold starts. Every other project gets `count`,
 * including when the project is unknown: a surprise bill is better than slow
 * dispatch during an incident.
 *
 * The Firebase CLI sets GCLOUD_PROJECT while it reads function options at deploy.
 */
export function warmInstances(count: number): number {
  return process.env.GCLOUD_PROJECT === STAGING_PROJECT_ID ? 0 : count
}
