async function sha256(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
export async function prepareSources(parts) {
  const files = parts.map((part) => part.sourceFile);
  const manifest = [];
  for (const file of files) {
    if (!file) throw Error("Open your model before placing an order.");
    manifest.push({
      name: file.name,
      conversion: parts[manifest.length].conversion,
      size: file.size,
      digest: await sha256(await file.arrayBuffer()),
    });
  }
  const input = JSON.stringify(manifest.map((f) => [f.name, f.size, f.digest]));
  return {
    files,
    manifest,
    digest: await sha256(new TextEncoder().encode(input)),
  };
}

// The browser holds receipts and display amounts only. Checkout reopens the
// signed worker output and independently verifies the entire project.
export function projectPricing($, enabled) {
  let sources = [];
  let current = "",
    response,
    timer,
    saving = false;
  const money = (n) =>
    (n / 100).toLocaleString("en-IN", {
      style: "currency",
      currency: "INR",
    });
  const buttons = [$("addProject"), $("buyProject")];
  function lock(value) {
    for (const b of buttons) b.disabled = value;
  }
  async function request(key, commit, originals, prepareUploads) {
    const res = await fetch("/api/quote/studio/pricing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...JSON.parse(key),
        commit,
        originals,
        prepareUploads,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw Error(body.error || "Pricing unavailable. Try again.");
    return body;
  }
  function render(q) {
    $("estimate").textContent = $("total").textContent = money(q.total);
    $("buyProject").hidden = !!q.guest && !q.guestCheckout;
    $("addProject").hidden = q.cartAvailable === false;
    const details = $("costLines");
    details.replaceChildren();
    function line(label, value) {
      const row = document.createElement("div");
      row.className = "priceLine";
      const amount = document.createElement("strong");
      amount.textContent = value;
      row.append(label, document.createElement("b"), amount);
      details.append(row);
    }
    line("Printing", money(q.subtotal - q.finishing));
    if (q.finishing) line("Finishing", money(q.finishing));
    if (q.discount)
      line("Bulk savings · " + q.percent + "%", "−" + money(q.discount));
    if (q.minimum) line("Minimum adjustment", money(q.minimum));
    if (q.tax) line(q.inclusive ? "GST included" : "GST", money(q.tax));
    line("Est. delivery", q.delivery ? money(q.delivery) : "Free");
    $("advice").textContent =
      (q.next
        ? "Add " + money(q.next.gap) + " for " + q.next.percent + "% off. "
        : "") +
      (q.guest
        ? q.cartAvailable
          ? "Guest prices are valid until the quote or this session expires."
          : "Guest checkout is unavailable in this preview."
        : "Print price locked for " +
          q.hours +
          "h when added. Delivery confirmed at checkout.");
  }
  function failure(e) {
    $("advice").textContent = e.message;
    $("retryPrice").hidden = false;
  }
  function refresh(pages, busy) {
    if (!enabled) return;
    const receipts = pages.map((p) => p.result?.receipt);
    sources = pages.map((p) => p.result?.sources);
    const complete = receipts.length && receipts.every(Boolean);
    $("projectOrder").hidden = !complete;
    $("estimate").textContent = "₹ —";
    if (complete) $("total").textContent = "—";
    $("advice").textContent = complete
      ? "Calculating your project…"
      : "Slice every plate to see the project price.";
    const key = complete
      ? JSON.stringify({
          receipts,
          color: $("colour").textContent,
          finish: $("finishing").value,
          quantity: Number($("repeats").value),
        })
      : "";
    lock(true);
    if (key === current && response) {
      render(response);
      lock(busy || saving);
      return;
    }
    current = key;
    response = null;
    clearTimeout(timer);
    $("costLines").replaceChildren();
    $("retryPrice").hidden = true;
    if (!complete || busy) return;
    timer = setTimeout(async () => {
      try {
        const q = await request(key);
        if (key !== current) return;
        response = q;
        render(q);
        lock(saving);
      } catch (e) {
        if (key === current) failure(e);
      }
    }, 250);
  }
  buttons.forEach(
    (btn, i) =>
      (btn.onclick = async () => {
        if (!response || saving) return;
        saving = true;
        lock(true);
        $("advice").textContent = "Securing your production files…";
        try {
          const key = current,
            approval = response.key,
            batch = sources;
          const originals = batch.map((plate) => plate.manifest);
          const { uploads } = await request(key, approval, originals, true);
          for (const [plate, source] of batch.entries()) {
            for (const [index, file] of source.files.entries()) {
              $("advice").textContent = "Saving original · " + file.name;
              const res = await fetch(uploads[plate][index], {
                method: "PUT",
                body: file,
                headers: { "Content-Type": "application/octet-stream" },
                credentials: "omit",
              });
              // A retried insert can already exist. The server still checks its full digest.
              if (!res.ok && res.status !== 409 && res.status !== 400)
                throw Error("Original upload interrupted. Please retry.");
            }
          }
          if (key !== current)
            throw Error("Project changed. Review your updated total.");
          const { ids, guest } = await request(key, approval, originals, false);
          window.top.location.href = i
            ? (guest ? "/cart/guest?project=" : "/cart/delivery?project=") +
              ids.join(",")
            : "/cart";
        } catch (e) {
          saving = false;
          response = null;
          failure(e);
        }
      }),
  );
  return refresh;
}
