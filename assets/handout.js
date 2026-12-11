// WebプログラミングⅠ 配布資料の共通スクリプト
// - 入力欄の内容を、このブラウザ（localStorage）に自動で保存する
// - 書いた内容を Markdown に書き出す（コピー・ファイル保存）
// - コマンドのコピーボタン、印刷の前に折りたたみを開く
(() => {
  const page = document.querySelector(".page");
  const storeBase = document.body.dataset.store;
  // 提出票のように「回ごとに別の内容」を持つページは、この欄の値で保存先を分ける
  const storeBy = document.body.dataset.storeBy;
  const savedLabel = document.querySelector("[data-saved]");

  const fields = () => [...page.querySelectorAll("input[name], textarea[name], select[name]")];

  const storeKey = () => {
    let key = `wp1:${storeBase}`;
    if (storeBy) {
      const by = page.querySelector(`[name="${storeBy}"]`);
      key += `:${by ? by.value : ""}`;
    }
    return key;
  };

  const readValue = (el) => (el.type === "checkbox" ? el.checked : el.value);
  // 書き出しで見せる値。選択肢は、値ではなく表示している文字にする
  const shownValue = (el) => {
    if (el.tagName === "SELECT") return el.value ? el.selectedOptions[0].text : "";
    return el.value.trim();
  };
  const writeValue = (el, value) => {
    if (el.type === "checkbox") el.checked = Boolean(value);
    else el.value = value ?? "";
  };
  // 保存が無いときの初期値に戻す
  const resetValue = (el) => {
    if (el.type === "checkbox") el.checked = el.defaultChecked;
    else if (el.tagName === "SELECT") el.selectedIndex = Math.max(0, [...el.options].findIndex((o) => o.defaultSelected));
    else el.value = el.defaultValue;
  };

  const fitTextarea = (el) => {
    // 折りたたみの中など、見えていない欄は高さを測れないので飛ばす
    if (el.offsetParent === null) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 4}px`;
  };

  const showSaved = (text) => {
    if (savedLabel) savedLabel.textContent = text;
  };

  const save = () => {
    if (!storeBase) return;
    const data = {};
    for (const el of fields()) {
      if (el.name === storeBy) continue;
      data[el.name] = readValue(el);
      // data-keep の欄（名前など）は、回を切り替えても引き継ぐ
      if ("keep" in el.dataset) localStorage.setItem(`wp1:${storeBase}:keep:${el.name}`, readValue(el));
    }
    try {
      localStorage.setItem(storeKey(), JSON.stringify(data));
      const now = new Date();
      showSaved(`このブラウザに保存しました（${now.getHours()}:${String(now.getMinutes()).padStart(2, "0")}）`);
    } catch {
      showSaved("保存できませんでした。書き出しで控えを取ってください");
    }
  };

  const load = () => {
    if (!storeBase) return;
    let data = {};
    try {
      data = JSON.parse(localStorage.getItem(storeKey()) ?? "{}");
    } catch {
      data = {};
    }
    for (const el of fields()) {
      if (el.name === storeBy) continue;
      const kept = "keep" in el.dataset ? localStorage.getItem(`wp1:${storeBase}:keep:${el.name}`) : null;
      if (el.name in data) writeValue(el, data[el.name]);
      else if (kept !== null) writeValue(el, kept);
      else resetValue(el);
    }
    page.querySelectorAll("textarea").forEach(fitTextarea);
    showSaved(Object.keys(data).length ? "このブラウザに保存してある内容を開きました" : "書いた内容は、このブラウザに自動で保存されます");
  };

  if (storeBase) {
    let timer;
    page.addEventListener("input", (event) => {
      if (event.target.tagName === "TEXTAREA") fitTextarea(event.target);
      if (event.target.name === storeBy) return;
      clearTimeout(timer);
      timer = setTimeout(save, 400);
    });
    page.addEventListener("change", (event) => {
      // 回を切り替えたら、その回の内容を開き直す
      if (storeBy && event.target.name === storeBy) {
        localStorage.setItem(`wp1:${storeBase}:last`, event.target.value);
        load();
        return;
      }
      save();
    });
    if (storeBy) {
      const last = localStorage.getItem(`wp1:${storeBase}:last`);
      const by = page.querySelector(`[name="${storeBy}"]`);
      if (last && by) by.value = last;
    }
    load();
  }

  // ---------- Markdown への書き出し ----------
  const clean = (text) => text.replace(/\s+/g, " ").trim();
  const cellText = (td) => {
    const parts = [];
    const checks = [...td.querySelectorAll('input[type="checkbox"]')];
    if (checks.length) {
      const on = checks.filter((c) => c.checked).map((c) => c.dataset.md ?? c.value);
      parts.push(on.join("・") || "—");
    }
    for (const el of td.querySelectorAll('input[type="text"], textarea, select')) {
      parts.push(shownValue(el) || "—");
    }
    // innerText なら <br> が空白になり、「APP_TITLEアプリ名」のようにくっつかない
    if (!parts.length) parts.push(clean(td.innerText));
    return parts.join(" ").replace(/\|/g, "\\|").replace(/\n+/g, "<br>");
  };

  const tableToMd = (table) => {
    const rows = [...table.querySelectorAll("tr")].map((tr) => [...tr.children].map(cellText));
    if (!rows.length) return "";
    const head = rows[0];
    const lines = [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`];
    for (const row of rows.slice(1)) lines.push(`| ${row.join(" | ")} |`);
    return lines.join("\n");
  };

  const fieldToMd = (field) => {
    const label = clean(field.querySelector(".lbl")?.textContent ?? "");
    const el = field.querySelector("input, textarea, select");
    if (!el) return "";
    if (el.tagName === "TEXTAREA") {
      const value = el.value.trim() || "（未記入）";
      return `**${label}**\n\n${value}`;
    }
    return `- **${label}**：${shownValue(el) || "（未記入）"}`;
  };

  const toMarkdown = () => {
    const out = [];
    const walk = (el) => {
      if (el.matches(".no-export, script, style, button, dialog, details.example")) return;
      if (el.matches("h1")) return out.push(`# ${clean(el.dataset.md ?? el.textContent)}`);
      if (el.matches("h2")) return out.push(`## ${clean(el.dataset.md ?? el.textContent)}`);
      if (el.matches("h3")) return out.push(`### ${clean(el.textContent)}`);
      if (el.matches(".field")) return out.push(fieldToMd(el));
      if (el.matches("table.form")) return out.push(tableToMd(el));
      if (el.matches("ul.checks")) {
        const items = [...el.querySelectorAll("li")].map((li) => {
          const box = li.querySelector('input[type="checkbox"]');
          return `- [${box?.checked ? "x" : " "}] ${clean(li.textContent)}`;
        });
        return out.push(items.join("\n"));
      }
      if (el.matches("[data-md-text]")) return out.push(clean(el.textContent));
      [...el.children].forEach(walk);
    };
    [...page.children].forEach(walk);
    const now = new Date().toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" });
    return `${out.filter(Boolean).join("\n\n")}\n\n---\n書き出した日時：${now}\n`;
  };

  const fileName = () => {
    const who = page.querySelector('[name="name"]')?.value.trim();
    const parts = [storeBase ?? "handout"];
    if (storeBy) parts.push(`week${page.querySelector(`[name="${storeBy}"]`)?.value ?? ""}`);
    if (who) parts.push(who);
    return `${parts.join("-")}.md`;
  };

  const dialog = document.querySelector("dialog.export");
  const output = dialog?.querySelector("textarea");
  const dialogNote = dialog?.querySelector("[data-note]");

  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // file:// で開いたときなど、clipboard API が使えない場合
      const tmp = document.createElement("textarea");
      tmp.value = text;
      document.body.append(tmp);
      tmp.select();
      const ok = document.execCommand("copy");
      tmp.remove();
      return ok;
    }
  };

  document.addEventListener("click", async (event) => {
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (!action) return;
    if (action === "export" && dialog) {
      output.value = toMarkdown();
      dialogNote.textContent = "";
      dialog.showModal();
    }
    if (action === "copy-md") {
      dialogNote.textContent = (await copyText(output.value)) ? "コピーしました" : "コピーできませんでした。上の枠から選んでコピーしてください";
    }
    if (action === "download-md") {
      const blob = new Blob([output.value], { type: "text/markdown" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = fileName();
      link.click();
      URL.revokeObjectURL(link.href);
      dialogNote.textContent = `${link.download} を保存しました`;
    }
    if (action === "close") dialog?.close();
    if (action === "print") window.print();
    if (action === "clear") {
      const target = storeBy ? "この回の内容" : "このページの内容";
      if (!confirm(`${target}を全部消します。先に書き出して控えを取りましたか？`)) return;
      localStorage.removeItem(storeKey());
      load();
      showSaved("消しました");
    }
  });

  // ---------- コマンドのコピー ----------
  for (const block of document.querySelectorAll(".code[data-copy]")) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "copy";
    button.textContent = "コピー";
    button.addEventListener("click", async () => {
      const ok = await copyText(block.querySelector("pre").innerText.trimEnd());
      button.textContent = ok ? "コピーしました" : "コピーできません";
      setTimeout(() => (button.textContent = "コピー"), 1600);
    });
    block.append(button);
  }

  document.addEventListener("toggle", (event) => {
    event.target.querySelectorAll?.("textarea").forEach(fitTextarea);
  }, true);

  // ---------- 印刷の前に、折りたたみを開いて入力欄の高さをそろえる ----------
  let closedBeforePrint = [];
  window.addEventListener("beforeprint", () => {
    closedBeforePrint = [...document.querySelectorAll("details:not([open])")];
    closedBeforePrint.forEach((d) => (d.open = true));
    page.querySelectorAll("textarea").forEach(fitTextarea);
  });
  window.addEventListener("afterprint", () => {
    closedBeforePrint.forEach((d) => (d.open = false));
  });
})();
