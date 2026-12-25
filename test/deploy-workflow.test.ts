import { describe, expect, it } from "vitest";
import CI_SOURCE from "../.github/workflows/ci.yml?raw";

function deploySteps(source: string): string[] {
  const deployJob = source.slice(source.indexOf("\n  deploy:"));
  return deployJob.split("\n      - ").slice(1);
}

describe("the deploy job in ci.yml", () => {
  const steps = deploySteps(CI_SOURCE);
  const healthIndex = steps.findIndex((step) => step.includes("/health"));
  const uploadIndex = steps.findIndex((step) => step.includes("npm run smoke"));
  const rollbackIndex = steps.findIndex((step) => step.includes("wrangler rollback"));

  it("runs the upload smoke test after the health check", () => {
    expect(healthIndex).toBeGreaterThan(-1);
    expect(uploadIndex).toBeGreaterThan(healthIndex);
  });

  it("rolls back when the upload smoke test fails", () => {
    expect(rollbackIndex).toBeGreaterThan(uploadIndex);
    expect(steps[uploadIndex]).toContain("id: upload-smoke");
    expect(steps[rollbackIndex]).toContain("steps.upload-smoke.outcome == 'failure'");
  });

  it("checks the site secrets before migrating, then deploys to that domain", () => {
    const secretsIndex = steps.findIndex((step) => step.includes("id: site-secrets"));
    const migrateIndex = steps.findIndex((step) => step.includes("migrations apply"));
    const deployIndex = steps.findIndex((step) => step.includes("wrangler deploy"));
    expect(secretsIndex).toBe(0);
    expect(steps[secretsIndex]).toContain('[ -z "$SITE_DOMAIN" ] || [ -z "$EMAIL_FROM" ]');
    expect(migrateIndex).toBeGreaterThan(secretsIndex);
    expect(steps[deployIndex]).toContain(`--define "SITE_ORIGIN:\\"https://\${SITE_DOMAIN}\\""`);
    expect(steps[deployIndex]).toContain(`--define "EMAIL_FROM:\\"\${EMAIL_FROM}\\""`);
    expect(steps[deployIndex]).toContain('--domain "$SITE_DOMAIN"');
    expect(steps[deployIndex]).toContain("SITE_DOMAIN: ${{ secrets.SITE_DOMAIN }}");
  });

  it("keeps the redirect domain attached on every deploy, and refuses one that would redirect to itself", () => {
    const secretsStep = steps.find((step) => step.includes("id: site-secrets"));
    const deployStep = steps.find((step) => step.includes("wrangler deploy"));
    expect(secretsStep).toContain('[ "$REDIRECT_DOMAIN" = "$SITE_DOMAIN" ]');
    expect(deployStep).toContain('if [ -n "$REDIRECT_DOMAIN" ]; then domains+=(--domain "$REDIRECT_DOMAIN"); fi');
    expect(deployStep).toContain(`--define "REDIRECT_DOMAIN:\\"\${REDIRECT_DOMAIN}\\""`);
    expect(deployStep).toContain('"${domains[@]}"');
    expect(deployStep).toContain("REDIRECT_DOMAIN: ${{ secrets.REDIRECT_DOMAIN }}");
  });

  it("reads the Cloudflare secrets from the repository, not a production environment", () => {
    const header = CI_SOURCE.slice(CI_SOURCE.indexOf("\n  deploy:"), CI_SOURCE.indexOf("\n    steps:", CI_SOURCE.indexOf("\n  deploy:")));
    const secretsStep = steps.find((step) => step.includes("id: site-secrets"));
    expect(header).not.toContain("environment:");
    expect(secretsStep).toContain('[ -z "$CLOUDFLARE_API_TOKEN" ] || [ -z "$CLOUDFLARE_ACCOUNT_ID" ]');
  });

  it("names the deploy by a version number, not its commit, and checks that /health reports it", () => {
    const deployJob = CI_SOURCE.slice(CI_SOURCE.indexOf("\n  deploy:"));
    const deployStep = steps.find((step) => step.includes("wrangler deploy"));
    expect(deployJob).toContain("APP_VERSION: 1.0.${{ github.run_number }}");
    expect(deployStep).toContain('--define "DEPLOYED_VERSION:\\"${APP_VERSION}\\""');
    expect(deployStep).not.toContain("github.sha");
    expect(steps[healthIndex]).toContain('[ "$version" = "$APP_VERSION" ]');
    expect(steps[healthIndex]).not.toContain("github.sha");
  });

  it("fails the deploy when the live site says payments or email are not set up, without rolling back", () => {
    const configuredIndex = steps.findIndex((step) => step.includes("id: configured"));
    const configured = steps[configuredIndex]!;
    expect(configuredIndex).toBeGreaterThan(uploadIndex);
    expect(configured).toContain('curl -fsS --retry 3 "https://${SITE_DOMAIN}/health"');
    expect(configured).toContain('if [ "$(echo "$health" | jq -r .payments_configured)" != true ]; then');
    expect(configured).toContain('if [ "$(echo "$health" | jq -r .email_configured)" != true ]; then');
    expect(configured).toContain('exit "$missing"');
    expect(configured.match(/secrets\.\w+/g)).toEqual(["secrets.SITE_DOMAIN"]);
    expect(steps[rollbackIndex]).not.toContain("steps.configured");
  });

  it("gives the smoke test the production site and the smoke event links", () => {
    expect(steps[healthIndex]).toContain('site="https://${SITE_DOMAIN}"');
    expect(steps[uploadIndex]).toContain("SMOKE_SITE_URL: https://${{ secrets.SITE_DOMAIN }}");
    expect(steps[uploadIndex]).toContain("SMOKE_EVENT_LINK: ${{ secrets.SMOKE_EVENT_LINK }}");
    expect(steps[uploadIndex]).toContain("SMOKE_OTHER_EVENT_LINK: ${{ secrets.SMOKE_OTHER_EVENT_LINK }}");
  });
});
