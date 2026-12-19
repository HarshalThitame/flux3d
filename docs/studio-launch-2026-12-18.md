# Flux3D Studio launch checklist · 18 December 2026

**Hold public promotion.** Production Razorpay is configured for Test Mode. The protected build deliberately blocks Studio checkout against that configuration. A Vercel Ready status only confirms that the application was built and deployed.

## Release records

| Target                                                                                         | Verified state                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Public website](https://flux3d.in/instant-quote)                                              | Git master 9b0fd0ea, deployment dpl_HiEzNCruB5vqGqhrLHV9CKVPZSxW, Studio pricing v2 off                                                                                            |
| [Protected review](https://flux3d-4fv6x4o13-harshalthitames-projects.vercel.app/instant-quote) | dpl_C9SGSvpVALKRSfhaHnkPmvi3i9qP, Vercel SSO required, pricing v2 enabled only on this deployment                                                                                  |
| Database                                                                                       | Studio pricing, order access and admin costs migrations applied. Encrypted pre-cost backup verified with a five-row materials restore. Storage objects require separate retention. |
| Ubuntu worker                                                                                  | Both slicer and relay active. Remote health check online.                                                                                                                          |
| Notifications                                                                                  | Email and WhatsApp delivery acceptance deferred by the owner. Existing integrations remain configured.                                                                             |

Review the new candidate only. Earlier protected builds predate the payment guard. The candidate shares production services. Avoid creating test customer accounts, orders or outbound messages there.

## Verified pricing snapshot

Production settings returned PLA ₹3.40/g, PETG ₹4/g, ABS ₹6/g, ASA ₹7/g and TPU ₹7.50/g. Machine pricing is enabled. Setup and minimum order are ₹0. Overhead is 2% and margin is 5%. Cart discounts are 5% at ₹5,000 and 10% at ₹10,000. Default shipping is ₹99 with free shipping from ₹500 after discounts, subject to destination and weight rules. Quotes are valid for 24 hours. GST is currently disabled. Confirm this setting with the owner before collecting money. No business settings were changed.

## Checks completed

- In a clean export of 9b0fd0ea with release files overlaid, 284 Vitest cases and five worker tests passed. TypeScript and targeted lint passed. The retry workflow was also tested with seven simulated responses. Its update has not been pushed or run on GitHub.
- The protected deployment returned 302 without Vercel access. With deployment access and no customer session, Studio returned 200, pricing 403, upload 401, invoice 401, admin notifications 401, original file 401 and delivery 307.
- Chromium and WebKit at 390 CSS pixels loaded five materials and requested sign-in. Three simultaneous guest sessions at widths 375, 414 and 1280 rendered distinct STL files without horizontal overflow. Physical device tests and concurrent authenticated checkouts remain unverified.
- A locally signed diagnostic POST to the protected webhook was accepted once. Invalid signature returned 400. Replay was acknowledged as a duplicate. The persisted event was verified and processed. Direct Razorpay delivery still needs verification.
- No pending, authorized or captured Studio attempts were found at preparation time. Repeat the check before cutover.

## Before public traffic

1. Rotate the exposed GitHub, Vercel, Supabase and Razorpay credentials and webhook secrets through their own dashboards. Coordinate dependent services before revocation. Keep secrets out of chat, Git, browser configuration and logs.
2. Use isolated staging credentials and database for Test Mode. Repeat authenticated multi-plate checkout, browser interruption, duplicate delivery and failed bank retry with a reachable test webhook. Check mobile upload on Android and iPhone. Verify the buyer invoice, private STL and admin tracking. Use the [earlier verification report](studio-production-testing-2026-12-18.md) for comparison.
3. Confirm owner approval for the live payment switch and public release. Configure the matching Live key pair, Live webhook secret, RAZORPAY_ENVIRONMENT=live and RAZORPAY_PAYMENTS_ENABLED=true securely. Check Classic and 3D Shop too, as they share the gateway. The public Live webhook destination is https://flux3d.in/api/webhooks/razorpay. Never use a Vercel sign-in URL as the public webhook.
4. Rebuild the reviewed source with the new environment and FLUX_STUDIO_PRICING=1 using a protected deployment without automatic domain assignment. Confirm the verified deployment ID and scope. Do not promote the current Test Mode artifact. Ensure the flag persists for later approved releases. Review the scoped patch before pushing because a push may trigger automatic deployment.
5. Verify the new gateway credentials, event subscriptions, payment retry workflow target and secret without logging credentials. Confirm a fresh backup, storage retention and working relay. Check that no unresolved payments would be stranded by the switch.

## Cutover and rollback

After approval, promote only the verified Live candidate. Confirm both domains resolve to it. Check Studio, Classic, 3D Shop, materials, delivery, login, paid order visibility, private file access and the webhook. Only make a real purchase with separate explicit authorization. Match the provider charge, invoice and all plates before fulfilment.

If the release has an issue before any live payments, restore the recorded previous deployment after checking its payment settings. It uses Test Mode. Once live money is involved, pause new payments first and preserve the live callback, webhook and order recovery path. Never move active Live payments to a Test Mode handler. Use the reviewed release with new payments paused and pricing off if required. Reconcile paid captures against order groups before reopening. Preserve orders, quote records, payment events, storage objects and additive migrations. Do not restore an old database over newer customer transactions.
