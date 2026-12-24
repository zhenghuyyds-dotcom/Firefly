import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import svelte from "@astrojs/svelte";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://20050621.xyz",
  output: "server",
  adapter: cloudflare({
    imageService: "passthrough",
  }),
  session: false,
  integrations: [svelte(), react()],
});
