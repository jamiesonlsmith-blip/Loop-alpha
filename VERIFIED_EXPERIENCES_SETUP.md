# Verified Experiences rollout

This preview does not take or publish real proof. Deploy only after the feature and database change are approved.

1. Apply the Verified Experiences migration in an approved environment. Confirm anonymous and authenticated database roles cannot read or write the proof table or call its three functions. Check the separate Community and recommendation preview changes before combining releases.
2. Set server-side `LOOP_VISIT_REVIEWER_IDS` to the UUIDs of explicitly designated reviewers; never expose this variable in client config. Obtain approval before adding other people. The app keeps the attachment control off if no reviewer is configured or the migration isn't present. A reviewer cannot inspect or decide their own pending proof. Reviewers use **Community → Review visit proof**.
3. Configure an approved daily database job to call `select public.expire_visit_proofs();` as a privileged role. Proof older than 14 days immediately stops being viewable or reviewable, and is purged on the next job or proof submission. Decisions purge image bytes immediately, as does deleting the post. The job is not scheduled by this preview.
4. Run the end-to-end flow with test accounts: post without proof; attach a redacted sample; confirm another account sees no media or pending status; then review and confirm a public badge and a single three-point reward. Confirm screen captures and raw receipts are not in logs or backups beyond the database project's approved retention policy.

Only a sanitized JPEG is stored. The browser rasterizes the photo; the server validates baseline JPEG and strips metadata markers. Reviewer authorization comes from a server-side allowlist against verified user IDs. No media, filenames, or storage URLs appear in the Community feed. Before approving a visit, check that the image actually supports a firsthand experience and that it references the post. A duplicate attachment cannot earn the bonus twice.
