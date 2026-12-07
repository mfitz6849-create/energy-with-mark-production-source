/* Energy With Mark: public three-page visual PDF, generated locally in the visitor's browser.
 * Uses the existing estimate response; never recalculates, guesses or stores customer figures.
 * The separate technical report remains available for detailed modelling.
 */
(function installEnergySnapshotPdf(root) {
  "use strict";
  const NAVY = [11, 31, 59];
  const BLUE = [4, 117, 177];
  const INK = [39, 53, 68];
  const MUTED = [85, 101, 117];
  const PALE = [241, 247, 251];
  const EDGE = [215, 228, 237];
  const GOLD = [233, 178, 74];
  const WHITE = [255, 255, 255];
  const LOGO_URL = "/assets/brand/ewm-lockup-horizontal-inverse.svg";
  const PORTRAIT_URL = "/assets/brand/mark-front.webp";
  let brandingPromise = null;
  const rasteriseBrandImage = (src, outWidth, outHeight, cover = false, mime = "image/png") => new Promise((resolve, reject) => {
    const photo = new Image();
    photo.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = outWidth;
        canvas.height = outHeight;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Image canvas unavailable");
        let sx = 0, sy = 0, sw = photo.naturalWidth, sh = photo.naturalHeight;
        if (cover) {
          const cropRatio = outWidth / outHeight;
          const sourceRatio = sw / sh;
          if (sourceRatio > cropRatio) { sw = sh * cropRatio; sx = (photo.naturalWidth - sw) / 2; }
          else { sh = sw / cropRatio; sy = (photo.naturalHeight - sh) / 2; }
        }
        context.drawImage(photo, sx, sy, sw, sh, 0, 0, outWidth, outHeight);
        resolve(canvas.toDataURL(mime, mime === "image/jpeg" ? 0.85 : undefined));
      } catch (error) { reject(error); }
    };
    photo.onerror = () => reject(new Error("Brand image unavailable: " + src));
    photo.src = src;
  });
  // Our approved SVG has a viewBox but no intrinsic width or height. Browsers give
  // such an SVG a default 300x150 viewport, which can crop its wide wordmark when
  // rasterised for jsPDF. Set an explicit 760x156 viewport before loading it.
  const loadApprovedLogoPng = async () => {
    const response = await fetch(LOGO_URL, { credentials: "same-origin" });
    if (!response.ok) throw new Error("Approved logo could not be loaded");
    const original = await response.text();
    if (!/^<svg\b/i.test(original.trim()) || !original.includes('viewBox="0 0 760 156"')) {
      throw new Error("Approved logo format changed; unable to render a complete wordmark");
    }
    const sized = original.replace(/<svg\b/i, '<svg width="760" height="156"');
    const localUrl = URL.createObjectURL(new Blob([sized], { type: "image/svg+xml;charset=utf-8" }));
    try { return await rasteriseBrandImage(localUrl, 1140, 234); }
    finally { URL.revokeObjectURL(localUrl); }
  };
  const loadBrandImages = () => {
    if (!brandingPromise) {
      brandingPromise = Promise.all([
        loadApprovedLogoPng(),
        rasteriseBrandImage(PORTRAIT_URL, 320, 420, true, "image/jpeg"),
      ]).then(([logoPng, portraitJpeg]) => ({ logoPng, portraitJpeg }))
        .catch(error => { brandingPromise = null; throw error; });
    }
    return brandingPromise;
  };
  const dateLabel = () => new Date().toLocaleDateString("en-AU", { timeZone: "Australia/Melbourne", day: "numeric", month: "long", year: "numeric" });
  const money = (value) => Number.isFinite(Number(value))
    ? Number(value).toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 })
    : "Not available";
  const whole = (value) => Number.isFinite(Number(value))
    ? Math.round(Number(value)).toLocaleString("en-AU")
    : "Not available";
  const range = (pair, format = money) => Array.isArray(pair) && pair.length === 2
    && pair.every((value) => value !== null && Number.isFinite(Number(value)))
    ? format(pair[0]) + " to " + format(pair[1]) : "Not yet known";
  const valid = (value) => value !== null && value !== undefined && Number.isFinite(Number(value));
  const hasRange = (pair) => Array.isArray(pair) && pair.length === 2 && pair.every(valid);
  const trunc = (text, n) => String(text || "").slice(0, n);

  function create({ estimate, input = {}, branding = null }) {
    if (!root.jspdf || typeof root.jspdf.jsPDF !== "function") throw new Error("PDF component unavailable");
    if (!estimate || !["estimate", "limited"].includes(estimate.status)) throw new Error("No matching estimate or bill check");
    const doc = new root.jspdf.jsPDF({ unit: "mm", format: "a4" });
    const W = 210, M = 16, U = W - 2 * M;
    const bill = valid(estimate.annual_bill_aud) && Number(estimate.annual_bill_aud) > 0 ? Number(estimate.annual_bill_aud) : null;
    const isEstimate = estimate.status === "estimate";
    const choices = Array.isArray(estimate.scenarios) ? estimate.scenarios : [];
    const a = choices.find((item) => item && item.name === "Solar option A");
    const b = choices.find((item) => item && item.name === "Solar option B");
    const solar = isEstimate && hasRange(a?.annual_savings_range_aud);
    const missingUsage = !(valid(input.kwh_period) && Number(input.kwh_period) > 0)
      && !(Array.isArray(input.monthly_usage_kwh) && input.monthly_usage_kwh.length === 12);
    const lowConfidence = !isEstimate || estimate.baseline_confidence === "low" || missingUsage;
    const existingSolar = input.existing_solar === "yes";
    const battery = estimate.battery || {};
    const wantsBattery = ["yes", "compare"].includes(input.battery_interest);
    const comparedBattery = wantsBattery && battery.status === "indicative_energy_comparison"
      && hasRange(battery.incremental_annual_savings_range_aud);
    const place = ({home:"Home",apartment:"Apartment",business:"Business",farm:"Farm",community:"Community site"})[input.property_type] || "Property";
    const title = place + " | " + (estimate.postcode || input.postcode || "postcode not given");
    const assessUrl = "https://energywithmark.com.au/free-assessment/?from=energy-snapshot&request=assessment#enquire";
    const priceText = (item) => hasRange(item?.installed_cost_range_aud) ? range(item.installed_cost_range_aud) : "Price needs checking";
    const savingsText = (item) => hasRange(item?.annual_savings_range_aud) ? range(item.annual_savings_range_aud) : "Savings need checking";
    const solarSize = (item) => valid(item?.size_kw) ? Number(item.size_kw).toLocaleString("en-AU", { maximumFractionDigits: 1 }) + " kW" : "Size needs checking";

    const setFont = (size, bold = false, color = INK) => {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(size);
      doc.setTextColor(...color);
    };
    const words = (value, x, y, w, size = 10, color = INK, lineH = 5, bold = false, maxLines = 10) => {
      setFont(size, bold, color);
      const parts = doc.splitTextToSize(String(value || ""), w);
      if (parts.length > maxLines) throw new Error("Snapshot text does not fit its layout");
      if (y + Math.max(0, parts.length - 1) * lineH > 279) throw new Error("Snapshot text would overlap the footer");
      doc.text(parts, x, y);
      return y + parts.length * lineH;
    };
    const panel = (x, y, w, h, fill = PALE, stroke = EDGE) => {
      doc.setFillColor(...fill); doc.setDrawColor(...stroke);
      doc.roundedRect(x, y, w, h, 3, 3, "FD");
    };
    const tag = (text, x, y) => words(text.toUpperCase(), x, y, U, 8.5, BLUE, 4, true, 1);
    const line = (x1, y1, x2, y2, color = EDGE) => {
      doc.setDrawColor(...color); doc.setLineWidth(0.35); doc.line(x1, y1, x2, y2);
    };
    const heading = (text, x, y, width = U) => words(text, x, y, width, 16, NAVY, 7.5, true, 2);
    const header = (kicker, page) => {
      doc.setFillColor(...NAVY); doc.rect(0, 0, W, 29, "F");
      if (branding?.logoPng && typeof doc.addImage === "function") {
        // Render the existing approved logo, not an invented replacement.
        doc.addImage(branding.logoPng, "PNG", M, 3.5, 101, 20.7, "ewm-approved-lockup");
      } else {
        doc.setFillColor(...BLUE); doc.roundedRect(M, 7, 11, 11, 2, 2, "F");
        words("EW", M + 1.8, 14.6, 10, 8.7, WHITE, 4, true, 1);
        words("ENERGY WITH MARK", M + 15, 11.5, 125, 11, WHITE, 5, true, 1);
        words("Solar  |  Batteries  |  Energy Advice", M + 15, 18.3, 140, 7.8, [208, 229, 242], 4, false, 1);
      }
      doc.setFillColor(182, 255, 59); doc.rect(0, 28, W, 1, "F");
      words(kicker, M, 39, U, 8.4, BLUE, 4, true, 1);
      setFont(7.5, false, MUTED); doc.text("Page " + page + " of 3", W - M, 39, { align: "right" });
    };
    const footer = () => {
      for (let i = 1; i <= 3; i++) {
        doc.setPage(i);
        line(M, 282, W - M, 282);
        setFont(7.4, false, MUTED); doc.text("Energy With Mark  |  First estimate  |  No purchase needed", M, 288);
        setFont(7.4, false, MUTED);
        doc.text(i + " / 3", W - M, 288, { align: "right" });
      }
    };
    const card = (x, y, w, label, value, note) => {
      panel(x, y, w, 37);
      words(label.toUpperCase(), x + 5, y + 8, w - 10, 8.2, BLUE, 4, true, 2);
      words(value, x + 5, y + 20, w - 10, String(value).length > 18 ? 11.5 : 14, NAVY, 6, true, 1);
      if (note) words(note, x + 5, y + 31, w - 10, 7.4, MUTED, 3.4, false, 1);
    };
    const linkArea = (x, y, w, h) => {
      if (typeof doc.link === "function") doc.link(x, y, w, h, { url: assessUrl });
    };
    const nextStep = (y, small = false) => {
      const h = small ? 28 : 32;
      panel(M, y, U, h, NAVY, NAVY);
      words("GET A FREE PERSONAL BILL CHECK", M + 7, y + 10, U - 14, small ? 11 : 12, WHITE, 5, true, 1);
      words("energywithmark.com.au/free-assessment", M + 7, y + 19, U - 14, 8.5, [211, 235, 251], 4, false, 1);
      linkArea(M, y, U, h);
    };

    // PAGE 1: the customer's answer, the visible scale of the estimate, and clear advice.
    header("01  YOUR ENERGY SNAPSHOT", 1);
    heading("Your power options, made simple", M, 49);
    words(title + "  |  Prepared " + dateLabel(), M, 57, U, 9.3, MUTED, 4.5, false, 2);
    panel(M, 66, U, 16, [255, 248, 236], [244, 226, 190]);
    words(isEstimate
      ? "This is a first estimate, not a quote. Your real bill may be different."
      : "This is a first bill check. We have not calculated solar savings for this property.",
      M + 4, 72, U - 8, 9.1, [115, 77, 28], 4.5, false, 2);
    const half = (U - 6) / 2;
    card(M, 89, half, "Yearly bill now", bill === null ? "Not yet known" : money(bill), "Based on the bill you entered");
    card(M + half + 6, 89, half, solar ? "Possible yearly savings" : "Solar saving", solar ? savingsText(a) : "Not yet known", solar ? "Option A, before site checks" : "A site check is needed");
    tag("WHAT COULD CHANGE YOUR BILL?", M, 137);
    if (solar && hasRange(a.remaining_bill_range_aud) && bill !== null) {
      const graphX = M + 6, graphW = U - 12;
      const drawBar = (y, value, colour) => {
        const pct = Math.max(0, Math.min(1, value / bill));
        doc.setFillColor(...EDGE); doc.roundedRect(graphX, y, graphW, 7, 1.5, 1.5, "F");
        if (pct > 0) { doc.setFillColor(...colour); doc.roundedRect(graphX, y, graphW * pct, 7, 1.5, 1.5, "F"); }
      };
      words("Bill now: " + money(bill) + " per year", graphX, 148, graphW, 9.2, INK, 4, true, 1);
      drawBar(152, bill, NAVY);
      words("With option A: " + range(a.remaining_bill_range_aud) + " per year", graphX, 169, graphW, 9.2, INK, 4, true, 1);
      const lowerBill = Math.max(0, Number(a.remaining_bill_range_aud[0]));
      const upperBill = Math.max(lowerBill, Number(a.remaining_bill_range_aud[1]));
      drawBar(173, upperBill, [162, 209, 235]);
      const lowerWidth = graphW * Math.max(0, Math.min(1, lowerBill / bill));
      if (lowerWidth > 0) {
        doc.setFillColor(...BLUE);
        doc.roundedRect(graphX, 173, lowerWidth, 7, 1.5, 1.5, "F");
      }
      words("Dark blue shows the lower bill estimate. Light blue shows how much higher it may be.", graphX, 189, graphW, 8.5, MUTED, 4, false, 2);
    } else {
      panel(M, 146, U, 48);
      words("We can check your bill, but a solar result needs more facts.", M + 5, 158, U - 10, 11, NAVY, 5.5, true, 2);
      words("A full bill, your daily power use and your roof details will help us give sound advice.", M + 5, 173, U - 10, 9.3, INK, 5, false, 3);
    }
    panel(M, 203, U, 43, PALE);
    tag("MARK'S FIRST ADVICE", M + 6, 214);
    const advice = existingSolar
      ? "You already have solar. Check what your system makes and what you still buy from the grid before adding more."
      : !solar
        ? "Start with a full bill and power-use check. This can show whether solar, a better power plan or no change makes sense."
        : lowConfidence
          ? "Solar may lower your bill. But we have not checked all your power use. Review your full bill before choosing a system."
          : "Solar may lower your bill. Compare both sizes against your full bill and roof before spending any money.";
    words(advice, M + 6, 226, U - 12, 10.8, INK, 5.7, false, 4);
    nextStep(250, true);

    // PAGE 2: three quick choices and an honest chart of net savings after system costs.
    doc.addPage();
    header("02  WHAT YOU COULD DO", 2);
    heading("Three simple choices", M, 49);
    words("There is no need to buy anything based on this first look.", M, 58, U, 9.3, MUTED, 4.5, false, 2);
    const choice = (y, n, label, body, note) => {
      panel(M, y, U, 31);
      doc.setFillColor(...BLUE); doc.circle(M + 10, y + 9, 5.5, "F");
      setFont(9.5, true, WHITE); doc.text(String(n), M + 10, y + 12, { align: "center" });
      words(label, M + 20, y + 8.5, U - 27, 10.7, NAVY, 4.5, true, 1);
      words(body, M + 20, y + 18, U - 27, 9.1, INK, 4.5, false, 2);
      words(note, M + 20, y + 27.2, U - 27, 8.2, MUTED, 4, false, 2);
    };
    choice(66, 1, "Keep things as they are",
      bill === null ? "We need your full bill to check today's cost." : "Current yearly bill: " + money(bill) + ". No new system to pay for.",
      "A better electricity plan may still help.");
    choice(100, 2, solar ? "Look at solar option A (" + solarSize(a) + ")" : "Check whether solar is a good fit",
      solar ? "Possible yearly savings: " + savingsText(a) + "." : "We need your power use and roof details before estimating savings.",
      solar ? "Guide price with GST: " + priceText(a) + ". Not a quote." : "No system size or price has been assumed.");
    choice(134, 3,
      comparedBattery ? "Consider a battery (" + whole(battery.usable_capacity_kwh) + " kWh)" :
        wantsBattery ? "Check whether a battery is worth it" :
        solar && b ? "Compare solar option B (" + solarSize(b) + ")" : "Get a personal bill and site check",
      comparedBattery ? "Possible extra yearly savings: " + range(battery.incremental_annual_savings_range_aud) + "." :
        wantsBattery ? "We need your usage and system details to check battery value." :
        solar && b ? "Possible yearly savings: " + savingsText(b) + "." :
        "We can check usage, tariffs, solar options and what will suit your site.",
      comparedBattery ? (valid(battery.installed_cost_aud)
        ? "Entered battery price: " + money(battery.installed_cost_aud) + ". Not a quote."
        : "No installed price was checked. Payback is not confirmed.") :
        wantsBattery ? "No battery price or payback has been assumed." :
        solar && b ? "Guide price with GST: " + priceText(b) + ". Not a quote." : "No need to commit to a purchase.");

    tag("YOUR 10-YEAR SOLAR MONEY PICTURE", M, 178);
    const tenYearRows = scenario => {
      if (!Array.isArray(scenario?.cashflows_10_years) || scenario.cashflows_10_years.length !== 11) return null;
      const rows = scenario.cashflows_10_years.map(row => ({
        year: Number(row?.year), value: Number(row?.cumulative),
      })).sort((left, right) => left.year - right.year);
      if (rows.some((row, i) => !Number.isFinite(row.value) || row.year !== i)) return null;
      return rows;
    };
    const chartA = solar ? tenYearRows(a) : null;
    const chartB = solar ? tenYearRows(b) : null;
    if (chartA) {
      words("Net savings after the estimated system cost and upkeep.", M, 187, U, 8.5, MUTED, 4, false, 1);
      const plotX = M + 23, plotY = 196, plotW = U - 29, plotH = 53;
      const values = [...chartA, ...(chartB || [])].map(row => row.value);
      const rawMin = Math.min(0, ...values), rawMax = Math.max(0, ...values);
      const span = Math.max(1, rawMax - rawMin);
      const rough = span / 4;
      const base = Math.pow(10, Math.floor(Math.log10(rough)));
      const tickSize = [1, 2, 5, 10].map(v => v * base).find(v => v >= rough) || 10 * base;
      const low = Math.floor(rawMin / tickSize) * tickSize;
      const high = Math.ceil(rawMax / tickSize) * tickSize;
      const denom = high === low ? 1 : high - low;
      const xAt = year => plotX + plotW * year / 10;
      const yAt = value => plotY + plotH * (high - value) / denom;
      for (let tick = low; tick <= high + tickSize / 2; tick += tickSize) {
        const yy = yAt(tick);
        doc.setDrawColor(...(tick === 0 ? [111, 129, 144] : EDGE));
        doc.setLineWidth(tick === 0 ? 0.7 : 0.25);
        doc.line(plotX, yy, plotX + plotW, yy);
        setFont(7, tick === 0, MUTED);
        doc.text(money(tick), plotX - 3, yy + 1.7, { align: "right" });
      }
      doc.setDrawColor(...MUTED); doc.setLineWidth(0.3);
      doc.line(plotX, plotY, plotX, plotY + plotH);
      for (let year = 0; year <= 10; year += 2) {
        setFont(7.6, false, MUTED);
        doc.text(String(year), xAt(year), plotY + plotH + 5, { align: "center" });
      }
      const drawSeries = (rows, colour) => {
        doc.setDrawColor(...colour); doc.setLineWidth(1.35);
        for (let i = 1; i < rows.length; i++) {
          doc.line(xAt(rows[i - 1].year), yAt(rows[i - 1].value),
            xAt(rows[i].year), yAt(rows[i].value));
        }
        const final = rows[10];
        doc.setFillColor(...colour);
        doc.circle(xAt(final.year), yAt(final.value), 1.25, "F");
      };
      drawSeries(chartA, BLUE);
      if (chartB) drawSeries(chartB, GOLD);
      doc.setFillColor(...BLUE); doc.rect(M, 259, 4.2, 2.2, "F");
      words("Option A (" + solarSize(a) + ")", M + 6.5, 261.4, 37, 8, INK, 4, true, 1);
      if (chartB) {
        doc.setFillColor(...GOLD); doc.rect(M + 44, 259, 4.2, 2.2, "F");
        words("Option B (" + solarSize(b) + ")", M + 50.5, 261.4, 35, 8, INK, 4, true, 1);
      }
      words("Blue line: " + money(chartA[10].value) + " at year 10." +
        (chartB ? " Gold line: " + money(chartB[10].value) + "." : ""), M + (chartB ? 90 : 48), 261.4,
        U - (chartB ? 90 : 48), 7.8, MUTED, 4, false, 1);
      words(wantsBattery
          ? "Solar-only chart. Battery costs and savings are not included. Not a promise."
          : "The $0 line shows when costs may be recovered. One model only - not a promise.",
        M, 270, U, 8.4, MUTED, 4, false, 2);
    } else {
      panel(M, 188, U, 73);
      words("We cannot show a sound ten-year savings chart yet.", M + 6, 203, U - 12, 11.2, NAVY, 5.5, true, 2);
      words("We need a full bill, your power-use pattern and reliable system costs.",
        M + 6, 218, U - 12, 10, INK, 5, false, 3);
      words("My advice: check those facts before you compare long-term returns.",
        M + 6, 243, U - 12, 9.5, INK, 5, false, 2);
    }

    // PAGE 3: provenance, uncertainty, advice, official incentive checking and clear CTA.
    doc.addPage();
    header("03  WHAT TO CHECK NEXT", 3);
    heading("What we know - and what we don't", M, 49);
    words("We have used your answers. Where facts are missing, the figures are only a guide.", M, 58, U, 9.4, MUTED, 4.5, false, 2);
    panel(M, 67, U, 47);
    tag("WHAT YOU TOLD US", M + 5, 77);
    words("Type of place: " + place + "  |  Postcode: " + (estimate.postcode || input.postcode || "not supplied"), M + 5, 88, U - 10, 9.5, INK, 4.8, false, 2);
    const enteredBill = valid(input.bill_total) && valid(input.bill_days)
      ? money(input.bill_total) + " for " + whole(input.bill_days) + " days"
      : "Not entered";
    words("Electricity bill: " + enteredBill, M + 5, 100, U - 10, 9.5, INK, 4.8, false, 2);
    words("Power use from bill: " + (missingUsage ? "Not supplied" : "Supplied"), M + 5, 110, U - 10, 9.5, INK, 4.8, false, 2);

    panel(M, 120, U, 59);
    tag("WHAT WE ASSUMED AND WHAT TO CHECK", M + 5, 130);
    const assumptionText = !isEstimate
      ? "We have checked a bill amount, but not estimated solar savings for this site."
      : missingUsage
        ? "You did not enter power use (kWh). We estimated it from broad power-price assumptions."
        : "We used the power use you entered, with broad local sunlight and solar-use assumptions.";
    words(assumptionText, M + 5, 142, U - 10, 9.3, INK, 4.7, false, 3);
    words("We still need the full bill, roof and shade details. An installer must check the wiring.", M + 5, 160, U - 10, 9.3, INK, 4.7, false, 3);
    words("Installer prices and rebates are not confirmed. Savings are not a promise.", M + 5, 174, U - 10, 8.5, MUTED, 4.0, false, 2);

    tag("HELP AND GOVERNMENT SUPPORT", M, 189);
    words("Some solar and battery programs may help with costs. Rules can change. Check energy.gov.au/rebates before relying on a rebate.", M, 200, U, 9, INK, 4.5, false, 3);
    if (typeof doc.link === "function") doc.link(M, 193, U, 18, { url: "https://www.energy.gov.au/rebates" });
    nextStep(213, true);

    // Branded personal signature: adapted from the owner's approved email signature.
    // Render as PDF text plus the existing approved portrait so details stay crisp.
    const signatureY = 245;
    const signatureGreen = [36, 91, 65];
    const signatureLime = [125, 199, 48];
    panel(M, signatureY, U, 33, WHITE, EDGE);
    doc.setFillColor(...signatureLime);
    doc.rect(M, signatureY, U, 1.15, "F");
    if (branding?.portraitJpeg && typeof doc.addImage === "function") {
      doc.addImage(branding.portraitJpeg, "JPEG", M + 3, signatureY + 3, 21, 25.5, "ewm-owner-portrait");
    }
    const signatureX = M + 28;
    words("ENERGY WITH MARK", signatureX, signatureY + 7, 68, 8.4, signatureGreen, 3.6, true, 1);
    words("Mark Fitzpatrick", signatureX, signatureY + 16, 67, 12.5, NAVY, 5.4, true, 1);
    words("Renewable Energy Specialist", signatureX, signatureY + 23.2, 67, 8.2, MUTED, 4, false, 1);
    line(signatureX, signatureY + 25.6, W - M - 3, signatureY + 25.6, signatureLime);
    words("SOLAR  •  BATTERIES  •  ENERGY ADVICE", signatureX, signatureY + 30.5, U - 32, 7.3, signatureGreen, 3.5, true, 1);
    const contactX = M + 106;
    const contactWidth = U - 110;
    words("M  0434 151 237", contactX, signatureY + 7.5, contactWidth, 8.5, signatureGreen, 3.7, false, 1);
    words("E  mark@energywithmark.com.au", contactX, signatureY + 15.7, contactWidth, 8.1, signatureGreen, 3.7, false, 1);
    words("W  energywithmark.com.au", contactX, signatureY + 23.5, contactWidth, 8.3, signatureGreen, 3.7, false, 1);
    if (typeof doc.link === "function") {
      doc.link(contactX, signatureY + 1.5, contactWidth, 8, { url: "tel:+61434151237" });
      doc.link(contactX, signatureY + 9.2, contactWidth, 8, { url: "mailto:mark@energywithmark.com.au" });
      doc.link(contactX, signatureY + 17.4, contactWidth, 8, { url: "https://energywithmark.com.au/" });
    }

    footer();
    if (typeof doc.setProperties === "function") doc.setProperties({
      title: "Energy With Mark - Your Energy Snapshot",
      subject: "First-look electricity and solar options; indicative only",
      author: "Energy With Mark",
      keywords: "energy, solar, bill, snapshot",
    });
    return doc;
  }

  async function download({ estimate, input }) {
    const branding = await loadBrandImages();
    const doc = create({ estimate, input, branding });
    const bytes = new Uint8Array(doc.output("arraybuffer"));
    if (bytes.length < 1000 || String.fromCharCode(...bytes.subarray(0, 5)) !== "%PDF-") {
      throw new Error("Invalid snapshot PDF");
    }
    const blob = new Blob([bytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "energy-with-mark-snapshot-" + String(estimate.postcode || input?.postcode || "energy") + ".pdf";
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    root.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  root.EWMEnergySnapshotPDF = Object.freeze({ create, download });
})(globalThis);
