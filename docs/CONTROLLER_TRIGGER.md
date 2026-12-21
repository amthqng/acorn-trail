# Run the Acorn Trail product pipeline manually

In GitHub Actions, open **Acorn Trail product pipeline**, select **Run workflow**, and run it from `main` with the schedule removal option unchecked.

## Remove the existing Cloudflare schedule

After this configuration reaches `main`, run the same workflow once with **One-time removal of the Cloudflare polling schedule** checked. This deploys only the existing `acorn-trail-controller-trigger` Worker with an empty cron list. Verify that the Worker’s **Triggers** settings in Cloudflare show no Cron Triggers.

This operation uses the existing Cloudflare API token and account ID configured in GitHub Actions.
