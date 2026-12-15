// Services Neon déclarés pour ce projet, appliqués à une branche par `neon deploy --branch <branche>` (CLI neon).
// Le compartiment « uploads » reçoit les photos, messages vocaux et justificatifs (lib/storage) ; son nom par défaut
// côté application est le paramètre media.storage_bucket.
import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  // Declare your Neon services here
  auth: false,
  buckets: {
    // "private" is the default; use "public_read" for anonymous reads
    uploads: { access: "private" },
  },
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      // Run `neon checkout <name>` to create a new branch with these settings
      return { ttl: "7d" };
    }
    // Existing branch: no changes
    return {};
  },
});
