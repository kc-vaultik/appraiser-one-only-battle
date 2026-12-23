/* Host settings for The Appraiser. Loaded before game.js. All optional.
   With everything empty the game is fully playable and credits stay on the device. */
window.APPRAISER_CONFIG = {
  credits: {
    enabled: true,
    // Base URL of the claim service in server/ once it is deployed, e.g.
    // "https://<project>.supabase.co/functions/v1/appraiser". Empty: nothing leaves the device.
    endpoint: "",
    // Or, with no endpoint, a page to open with ?credits=&device= on it.
    claimUrl: "",
    // "vaultik" or "collect". Sent with every claim and shown in the consent line.
    partner: "vaultik",
    // One line under the total, e.g. what credits can be redeemed for.
    // Leave empty until the redemption terms are real and approved.
    redeemLine: "",
  },
  // When framed inside another app: that app's origin, to receive round results by postMessage.
  embedOrigin: "",
};
