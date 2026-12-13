/* JLJ ShipFuse — CSP-Safe Client Controller (Obsidian Circuit Breaker UI) */
(function () {
  'use strict';

  var STORAGE_THEME = 'shipfuse-theme';
  var STORAGE_KEY = 'shipfuse_license_key';
  var STORAGE_TIER = 'shipfuse_license_tier';
  var STORAGE_SEEN = 'shipfuse_seen_v1';

  function getStoredLicenseKey() {
    try {
      return localStorage.getItem(STORAGE_KEY) || '';
    } catch (_e) {
      return '';
    }
  }

  function setTheme(next) {
    if (next !== 'light' && next !== 'dark') return;
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(STORAGE_THEME, next);
    } catch (_e) {}
  }

  function initTheme() {
    var saved = 'dark';
    try {
      var s = localStorage.getItem(STORAGE_THEME);
      if (s === 'light' || s === 'dark') saved = s;
    } catch (_e) {}
    document.documentElement.setAttribute('data-theme', saved);

    document.querySelectorAll('[data-toggle-theme="1"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var cur = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
        setTheme(cur === 'dark' ? 'light' : 'dark');
      });
    });
  }

  function initCopyButtons() {
    document.querySelectorAll('button[data-copy-text]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var text = btn.getAttribute('data-copy-text') || '';
        if (!text || !navigator.clipboard) return;
        navigator.clipboard
          .writeText(text)
          .then(function () {
            var prev = btn.textContent;
            btn.textContent = 'Copied';
            setTimeout(function () {
              btn.textContent = prev;
            }, 1600);
          })
          .catch(function () {});
      });
    });
  }

  function apiHeaders() {
    var headers = { 'Content-Type': 'application/json' };
    var key = getStoredLicenseKey();
    if (key) {
      headers.Authorization = 'Bearer ' + key;
    }
    return headers;
  }

  function postJson(path, payload) {
    return fetch(path, {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.json().then(function (data) {
        return { status: res.status, ok: res.ok, data: data };
      });
    });
  }

  function pingTelemetry(eventName) {
    try {
      fetch('/api/v1/telemetry/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: eventName }),
        keepalive: true
      }).catch(function () {});
    } catch (_e) {}
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof text === 'string') node.textContent = text;
    return node;
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function formatUsd(val) {
    return '$' + Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function renderReport(container, report, titleText, subText) {
    if (!container || !report) return;
    clearNode(container);
    container.classList.remove('hidden');

    var bar = el('div', 'receipt-bar');
    var left = el('div');
    left.appendChild(el('span', 'receipt-title', titleText || 'Audit Receipt'));
    if (subText) {
      left.appendChild(el('span', 'receipt-sub', subText));
    }
    bar.appendChild(left);

    var verdictCls =
      report.verdict === 'SHIP_READY'
        ? 'verdict-badge verdict-ship'
        : report.verdict === 'WARN'
          ? 'verdict-badge verdict-warn'
          : 'verdict-badge verdict-nogo';
    bar.appendChild(el('span', verdictCls, report.verdict.replace('_', ' ')));
    container.appendChild(bar);

    var hourly = report.blastRadius ? report.blastRadius.hourlyUsd : 0;
    var daily = report.blastRadius ? report.blastRadius.dailyUsd : 0;
    var kpis = el('div', 'kpi-strip');
    var items = [
      { label: 'Score', value: String(report.score) + '/100', danger: report.score < 60 },
      { label: 'Findings', value: String(report.findings ? report.findings.length : 0), danger: false },
      { label: 'Blast Radius / hr', value: formatUsd(hourly), danger: hourly > 0 },
      { label: 'Blast Radius / day', value: formatUsd(daily), danger: false }
    ];
    items.forEach(function (item) {
      var box = el('div', 'kpi-box');
      box.appendChild(el('div', 'kpi-label', item.label));
      box.appendChild(el('div', item.danger ? 'kpi-value kpi-value-danger' : 'kpi-value', item.value));
      kpis.appendChild(box);
    });
    container.appendChild(kpis);

    if (report.categories) {
      var fuseBar = el('div', 'fuse-strip');
      ['COST', 'SUPA', 'PAY', 'APP', 'LIVE'].forEach(function (cat) {
        var c = report.categories[cat];
        if (!c) return;
        var st = c.status || 'SAFE';
        fuseBar.appendChild(el('span', 'fuse-pill fuse-' + st.toLowerCase(), cat + ' · ' + st));
      });
      container.appendChild(fuseBar);
    }

    if (!report.findings || report.findings.length === 0) {
      container.appendChild(el('div', 'status-banner', 'All fuses SAFE — 0 findings detected.'));
      return;
    }

    var list = el('div', 'finding-list');
    report.findings.forEach(function (f, idx) {
      var row = el('details', 'finding-row');
      if (idx === 0) {
        row.setAttribute('open', '');
      }

      var summary = el('summary', 'finding-summary');
      var sumLeft = el('div', 'finding-summary-left');
      sumLeft.appendChild(el('span', 'sev-pill sev-' + f.severity, f.severity));
      sumLeft.appendChild(el('span', 'tag', f.ruleId));
      sumLeft.appendChild(el('span', 'finding-title', f.title));
      summary.appendChild(sumLeft);

      var sumRight = el('div', 'finding-summary-right');
      sumRight.appendChild(el('span', '', f.filePath + ':' + f.line));
      if (f.gated) {
        sumRight.appendChild(el('span', 'lock-chip', 'Launch Pass'));
      }
      summary.appendChild(sumRight);
      row.appendChild(summary);

      var detail = el('div', 'finding-detail');
      detail.appendChild(el('p', 'finding-msg', f.message));
      if (f.snippet) {
        detail.appendChild(el('pre', 'code-block', f.snippet));
      }
      if (f.fixPrompt) {
        if (f.gated) {
          var upBox = el('div', 'upgrade-inline');
          String(f.fixPrompt)
            .split('\n')
            .forEach(function (line) {
              var trimmed = line.trim();
              if (!trimmed) return;
              var urlMatch = trimmed.match(/^(.*?)(https:\/\/buy\.polar\.sh\/[^\s]+)$/);
              if (urlMatch) {
                var uRow = el('div', 'upgrade-inline-row');
                uRow.appendChild(el('span', '', urlMatch[1].replace(/^[-\s]+/, '').replace(/:\s*$/, '')));
                var a = el('a', 'btn btn-primary btn-sm', 'Unlock on Polar');
                a.href = urlMatch[2];
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
                a.setAttribute('data-checkout', '1');
                uRow.appendChild(a);
                upBox.appendChild(uRow);
              }
            });
          detail.appendChild(upBox);
        } else {
          var promptHead = el('div', 'prompt-head');
          promptHead.appendChild(el('div', 'field-label', 'AI Fix Prompt'));
          var copyBtn = el('button', 'copy-mini', 'Copy Prompt');
          copyBtn.type = 'button';
          (function (btnRef, textToCopy) {
            btnRef.addEventListener('click', function () {
              if (!navigator.clipboard) return;
              navigator.clipboard
                .writeText(textToCopy)
                .then(function () {
                  btnRef.textContent = 'Copied';
                  pingTelemetry('export_download');
                  setTimeout(function () {
                    btnRef.textContent = 'Copy Prompt';
                  }, 1600);
                })
                .catch(function () {});
            });
          })(copyBtn, f.fixPrompt);
          promptHead.appendChild(copyBtn);
          detail.appendChild(promptHead);
          detail.appendChild(el('pre', 'code-block', f.fixPrompt));
        }
      }
      if (f.patchSnippet) {
        detail.appendChild(el('div', 'field-label', 'Patch Snippet'));
        detail.appendChild(el('pre', 'code-block', f.patchSnippet));
      }

      row.appendChild(detail);
      list.appendChild(row);
    });
    container.appendChild(list);
  }

  function showError(container, msg) {
    if (!container) return;
    clearNode(container);
    container.classList.remove('hidden');
    container.appendChild(el('div', 'status-banner', msg));
  }

  function initHomeScanner() {
    var form = document.getElementById('scan-url-form');
    var input = document.getElementById('scan-url-input');
    var demoBtn = document.getElementById('scan-demo-btn');
    var resultBox = document.getElementById('scan-result');
    if (!form || !input || !resultBox) return;

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var target = input.value.trim();
      if (!target) {
        showError(resultBox, 'Enter an https:// URL to scan.');
        return;
      }
      showError(resultBox, 'Running passive SSRF-safe scan...');
      postJson('/api/v1/scan-url', { url: target })
        .then(function (res) {
          if (!res.ok || !res.data.ok) {
            showError(resultBox, res.data.error || 'Live scan failed.');
            return;
          }
          renderReport(resultBox, res.data.report, 'Live Receipt', res.data.scannedOrigin);
        })
        .catch(function () {
          showError(resultBox, 'Network error while contacting ShipFuse scanner.');
        });
    });

    if (demoBtn) {
      demoBtn.addEventListener('click', function () {
        showError(resultBox, 'Auditing vulnerable sample...');
        var demoFiles = [
          {
            path: 'app/api/chat/route.ts',
            content:
              "import OpenAI from 'openai';\nconst openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });\nexport async function POST(req: Request) {\n  const { prompt } = await req.json();\n  const res = await openai.chat.completions.create({ model: 'gpt-4o', messages: [{ role: 'user', content: prompt }] });\n  return Response.json(res);\n}"
          },
          {
            path: 'supabase/migrations/001_init.sql',
            content:
              'CREATE TABLE public.invoices (id uuid PRIMARY KEY, user_id uuid, amount int);\nCREATE POLICY "open_read" ON public.invoices FOR SELECT USING (true);'
          },
          {
            path: 'app/api/webhooks/stripe/route.ts',
            content:
              "export async function POST(req: Request) {\n  const event = await req.json();\n  if (event.type === 'checkout.session.completed') {\n    return Response.json({ ok: true });\n  }\n  return Response.json({ ok: true });\n}"
          },
          {
            path: 'app/actions/upgrade.ts',
            content:
              "'use server';\nexport async function grantPlan(userId: string) {\n  await db.users.update({ where: { id: userId }, data: { isPro: true } });\n}"
          }
        ];
        postJson('/api/v1/scan-files', { files: demoFiles })
          .then(function (res) {
            if (!res.ok || !res.data.ok) {
              showError(resultBox, res.data.error || 'Demo audit failed.');
              return;
            }
            renderReport(resultBox, res.data.report, 'Demo Audit', '4 vulnerable files');
          })
          .catch(function () {
            showError(resultBox, 'Demo audit failed.');
          });
      });
    }

    var modeButtons = document.querySelectorAll('.mode-btn[data-home-mode]');
    var urlPane = document.getElementById('home-mode-url');
    var codePane = document.getElementById('home-mode-code');
    modeButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-home-mode');
        modeButtons.forEach(function (b) {
          var active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        if (urlPane) urlPane.classList.toggle('hidden', mode !== 'url');
        if (codePane) codePane.classList.toggle('hidden', mode !== 'code');
      });
    });

    var homeCodeForm = document.getElementById('home-code-form');
    var homeCodePath = document.getElementById('home-code-path');
    var homeCodeInput = document.getElementById('home-code-input');
    var homeCodeSample = document.getElementById('home-code-sample');
    var HOME_SAMPLES = {
      'supabase/migrations/001_init.sql':
        'CREATE TABLE public.invoices (\n  id uuid PRIMARY KEY,\n  user_id uuid NOT NULL,\n  amount_cents int NOT NULL\n);\n\nCREATE POLICY "open_read" ON public.invoices FOR SELECT USING (true);',
      'app/api/chat/route.ts':
        "import OpenAI from 'openai';\nconst openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });\nexport async function POST(req: Request) {\n  const { prompt } = await req.json();\n  const res = await openai.chat.completions.create({ model: 'gpt-4o', messages: [{ role: 'user', content: prompt }] });\n  return Response.json(res);\n}",
      'app/api/webhooks/stripe/route.ts':
        "export async function POST(req: Request) {\n  const event = await req.json();\n  if (event.type === 'checkout.session.completed') {\n    await db.users.update({ where: { id: event.userId }, data: { isPro: true } });\n  }\n  return Response.json({ ok: true });\n}",
      'app/actions/billing.ts':
        "'use server';\nexport async function grantPlan(userId: string) {\n  await db.users.update({ where: { id: userId }, data: { isPro: true } });\n}",
      '.mcp.json':
        '{\n  "mcpServers": {\n    "github": {\n      "command": "npx",\n      "args": ["-y", "@modelcontextprotocol/server-github"],\n      "env": { "GITHUB_TOKEN": "' +
        'ghp' +
        '_demo1234567890abcdef1234567890abcd" }\n    }\n  }\n}'
    };

    if (homeCodeSample && homeCodeInput && homeCodePath) {
      homeCodeSample.addEventListener('click', function () {
        var key = homeCodePath.value;
        homeCodeInput.value = HOME_SAMPLES[key] || HOME_SAMPLES['supabase/migrations/001_init.sql'];
      });
    }

    if (homeCodeForm && homeCodeInput && homeCodePath) {
      homeCodeForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var code = homeCodeInput.value;
        if (!code.trim()) {
          showError(resultBox, 'Paste source code or click Load Sample first.');
          return;
        }
        pingTelemetry('file_drop');
        showError(resultBox, 'Auditing code in memory...');
        postJson('/api/v1/scan-files', {
          files: [{ path: homeCodePath.value, content: code }]
        })
          .then(function (res) {
            if (!res.ok || !res.data.ok) {
              showError(resultBox, res.data.error || 'Code audit failed.');
              return;
            }
            renderReport(resultBox, res.data.report, 'Inline Audit', homeCodePath.value);
          })
          .catch(function () {
            showError(resultBox, 'Network error during code audit.');
          });
      });
    }

    // Static client-only preview receipt (0 network calls -> does NOT inflate toolRuns telemetry)
    var STATIC_SAMPLE_REPORT = {
      score: 12,
      verdict: 'NO_GO',
      tierApplied: 'free',
      detectedStack: ['nextjs', 'supabase', 'stripe', 'openai'],
      blastRadius: { hourlyUsd: 142.5, dailyUsd: 3420.0 },
      categories: {
        COST: { status: 'BLOWN' },
        SUPA: { status: 'BLOWN' },
        PAY: { status: 'BLOWN' },
        APP: { status: 'WARN' },
        LIVE: { status: 'SAFE' }
      },
      findings: [
        {
          ruleId: 'COST-001',
          severity: 'CRITICAL',
          title: 'Unthrottled Public AI Route (No Rate Limit)',
          filePath: 'app/api/chat/route.ts',
          line: 5,
          message:
            'Public POST route invokes OpenAI gpt-4o without rate limiting, auth verification, or max_tokens cap (~$142.50/hr at 100 req/min).',
          snippet: "openai.chat.completions.create({ model: 'gpt-4o', messages: [{ role: 'user', content: prompt }] })",
          fixPrompt:
            'Add sliding-window rate limiting, verify user session with getUser(), and cap max_tokens <= 1024 in app/api/chat/route.ts:5.',
          gated: false
        },
        {
          ruleId: 'SUPA-002',
          severity: 'CRITICAL',
          title: 'Permissive Supabase RLS Policy USING (true)',
          filePath: 'supabase/migrations/001_init.sql',
          line: 2,
          message:
            'Table public.invoices allows any anonymous or cross-tenant caller to read every customer row via USING (true).',
          snippet: 'CREATE POLICY "open_read" ON public.invoices FOR SELECT USING (true);',
          fixPrompt:
            '- Indie Launch Pass ($12 one-time): https://buy.polar.sh/polar_cl_fRTeD96g2WYTeynvt15JqbkTl2DHtQFISdAOb3yd4UV\n- Pro / Agency ($9/mo): https://buy.polar.sh/polar_cl_vvi5AfK8kAZorT4Uno9VmlKtkwOhOZeIF2F0y1bWx7D',
          gated: true
        },
        {
          ruleId: 'PAY-002',
          severity: 'CRITICAL',
          title: 'Stripe Webhook Missing Raw-Body Signature Verification',
          filePath: 'app/api/webhooks/stripe/route.ts',
          line: 2,
          message:
            'Webhook parses req.json() without verifying stripe-signature via stripe.webhooks.constructEvent(await req.text(), sig, secret).',
          snippet: 'const event = await req.json();',
          fixPrompt:
            '- Indie Launch Pass ($12 one-time): https://buy.polar.sh/polar_cl_fRTeD96g2WYTeynvt15JqbkTl2DHtQFISdAOb3yd4UV\n- Pro / Agency ($9/mo): https://buy.polar.sh/polar_cl_vvi5AfK8kAZorT4Uno9VmlKtkwOhOZeIF2F0y1bWx7D',
          gated: true
        }
      ]
    };
    renderReport(resultBox, STATIC_SAMPLE_REPORT, 'Sample Receipt', 'Click any row to inspect');
  }

  function initCodeAuditorTool(cfg) {
    var form = document.getElementById(cfg.formId);
    var input = document.getElementById(cfg.inputId);
    var sampleBtn = document.getElementById(cfg.sampleBtnId);
    var resultBox = document.getElementById(cfg.resultId);
    if (!form || !input || !resultBox) return;

    if (sampleBtn) {
      sampleBtn.addEventListener('click', function () {
        input.value = cfg.sampleCode;
      });
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var code = input.value;
      if (!code.trim()) {
        showError(resultBox, 'Paste source code or click Load Sample first.');
        return;
      }
      pingTelemetry('file_drop');
      postJson('/api/v1/scan-files', {
        files: [{ path: cfg.virtualPath, content: code }]
      })
        .then(function (res) {
          if (!res.ok || !res.data.ok) {
            showError(resultBox, res.data.error || 'Audit failed.');
            return;
          }
          renderReport(resultBox, res.data.report, cfg.title, cfg.virtualPath);
        })
        .catch(function () {
          showError(resultBox, 'Network error during audit.');
        });
    });
  }

  function initBillShockTool() {
    var form = document.getElementById('tool-bill-form');
    var modelEl = document.getElementById('bill-model');
    var rpmRange = document.getElementById('bill-rpm-range');
    var rpmInput = document.getElementById('bill-rpm');
    var inTok = document.getElementById('bill-in-tokens');
    var outTok = document.getElementById('bill-out-tokens');
    var outHour = document.getElementById('bill-hourly');
    var outDay = document.getElementById('bill-daily');
    var outMonth = document.getElementById('bill-monthly');
    var outMeta = document.getElementById('bill-meta');
    if (!form || !modelEl || !rpmInput || !outHour) return;

    function compute() {
      var rpm = Number(rpmInput.value || 100);
      var inputTokens = Number(inTok ? inTok.value : 1500);
      var outputTokens = Number(outTok ? outTok.value : 2000);
      postJson('/api/v1/bill-shock', {
        model: modelEl.value,
        requestsPerMinute: rpm,
        inputTokens: inputTokens,
        outputTokens: outputTokens
      })
        .then(function (res) {
          if (!res.ok || !res.data.ok) return;
          var est = res.data.estimate;
          outHour.textContent = formatUsd(est.hourlyUsd);
          outDay.textContent = formatUsd(est.dailyUsd);
          outMonth.textContent = formatUsd(est.dailyUsd * 30);
          if (outMeta) {
            outMeta.textContent =
              est.model.displayName +
              ' · ' +
              est.requestsPerHour.toLocaleString('en-US') +
              ' req/hr · $' +
              est.costPerRequestUsd.toFixed(5) +
              '/req';
          }
        })
        .catch(function () {});
    }

    if (rpmRange) {
      rpmRange.addEventListener('input', function () {
        rpmInput.value = rpmRange.value;
        compute();
      });
    }
    rpmInput.addEventListener('input', function () {
      if (rpmRange) rpmRange.value = rpmInput.value;
      compute();
    });
    modelEl.addEventListener('change', compute);
    if (inTok) inTok.addEventListener('change', compute);
    if (outTok) outTok.addEventListener('change', compute);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      compute();
    });
    compute();
  }

  function initCursorRulesTool() {
    var form = document.getElementById('tool-cursor-form');
    var mdcOut = document.getElementById('cursor-mdc-out');
    var claudeOut = document.getElementById('claude-md-out');
    var copyMdc = document.getElementById('copy-mdc-btn');
    var copyClaude = document.getElementById('copy-claude-btn');
    var upgradeBanner = document.getElementById('cursor-upgrade-banner');
    var upgradeText = document.getElementById('cursor-upgrade-text');
    if (!form || !mdcOut || !claudeOut) return;

    function generate() {
      var boxes = form.querySelectorAll('input[name="stack"]:checked');
      var stack = [];
      boxes.forEach(function (b) {
        stack.push(b.value);
      });
      postJson('/api/v1/cursor-rules', { stack: stack })
        .then(function (res) {
          if (!res.ok || !res.data.ok) return;
          mdcOut.textContent = res.data.cursorMdc || '';
          claudeOut.textContent = res.data.claudeMd || '';
          var isGated = Boolean(res.data.gated);
          if (upgradeBanner) {
            upgradeBanner.classList.toggle('hidden', !isGated);
          }
          if (upgradeText && isGated) {
            upgradeText.textContent =
              'Free preview shows 3 guardrails (' +
              String(res.data.lockedRulesCount || 0) +
              ' stack rules locked). Unlock full pack:';
          }
          if (copyMdc) copyMdc.textContent = isGated ? 'Copy Preview .mdc' : 'Copy Full .mdc';
          if (copyClaude) copyClaude.textContent = isGated ? 'Copy Preview CLAUDE.md' : 'Copy Full CLAUDE.md';
        })
        .catch(function () {});
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      generate();
    });
    form.querySelectorAll('input[name="stack"]').forEach(function (cb) {
      cb.addEventListener('change', generate);
    });

    if (copyMdc) {
      copyMdc.addEventListener('click', function () {
        if (navigator.clipboard) {
          navigator.clipboard.writeText(mdcOut.textContent || '');
          copyMdc.textContent = 'Copied';
          pingTelemetry('export_download');
        }
      });
    }
    if (copyClaude) {
      copyClaude.addEventListener('click', function () {
        if (navigator.clipboard) {
          navigator.clipboard.writeText(claudeOut.textContent || '');
          copyClaude.textContent = 'Copied';
          pingTelemetry('export_download');
        }
      });
    }
    generate();
  }

  function initLicenseVerifier() {
    var form = document.getElementById('license-form');
    var input = document.getElementById('license-key-input');
    var status = document.getElementById('license-status');
    if (!form || !input || !status) return;

    var existing = getStoredLicenseKey();
    if (existing) {
      input.value = existing;
    }

    var drawer = document.getElementById('activated');
    if (drawer && window.location.hash === '#activated') {
      drawer.setAttribute('open', '');
      setTimeout(function () {
        input.focus();
      }, 150);
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var key = input.value.trim();
      if (!key) {
        status.textContent = 'Enter a Polar.sh license key.';
        status.classList.remove('hidden');
        return;
      }
      status.textContent = 'Verifying license key...';
      status.classList.remove('hidden');
      postJson('/api/v1/license/verify', { key: key })
        .then(function (res) {
          if (res.data && res.data.valid) {
            try {
              localStorage.setItem(STORAGE_KEY, key);
              localStorage.setItem(STORAGE_TIER, res.data.tier);
            } catch (_e) {}
            status.textContent = 'Active: ' + (res.data.productName || res.data.tier) + ' (' + res.data.tier + ')';
          } else {
            status.textContent = 'Key status: ' + ((res.data && res.data.status) || 'invalid');
          }
        })
        .catch(function () {
          status.textContent = 'Unable to reach license verification endpoint.';
        });
    });
  }

  function initCheckoutTracking() {
    document.addEventListener('click', function (ev) {
      var target = ev.target;
      if (!target || typeof target.closest !== 'function') return;
      var link = target.closest('a[data-checkout="1"], a[href^="https://buy.polar.sh/"]');
      if (link) {
        pingTelemetry('checkout_click');
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initTheme();
    initCopyButtons();
    initHomeScanner();
    initBillShockTool();
    initCursorRulesTool();
    initLicenseVerifier();
    initCheckoutTracking();

    initCodeAuditorTool({
      formId: 'tool-rls-form',
      inputId: 'tool-rls-input',
      sampleBtnId: 'tool-rls-sample',
      resultId: 'tool-rls-result',
      virtualPath: 'supabase/migrations/001_schema.sql',
      title: 'Supabase RLS Audit',
      sampleCode:
        'CREATE TABLE public.orders (\n  id uuid PRIMARY KEY,\n  user_id uuid NOT NULL,\n  total_cents int NOT NULL\n);\n\nCREATE POLICY "anyone_can_read" ON public.orders FOR SELECT USING (true);'
    });

    initCodeAuditorTool({
      formId: 'tool-stripe-form',
      inputId: 'tool-stripe-input',
      sampleBtnId: 'tool-stripe-sample',
      resultId: 'tool-stripe-result',
      virtualPath: 'app/api/webhooks/stripe/route.ts',
      title: 'Stripe / Polar Webhook Audit',
      sampleCode:
        "export async function POST(req: Request) {\n  const body = await req.json();\n  const { price, credits } = body;\n  if (body.type === 'checkout.session.completed') {\n    await db.credits.add({ price, credits });\n  }\n  return Response.json({ received: true });\n}"
    });

    initCodeAuditorTool({
      formId: 'tool-secret-form',
      inputId: 'tool-secret-input',
      sampleBtnId: 'tool-secret-sample',
      resultId: 'tool-secret-result',
      virtualPath: 'src/lib/env.ts',
      title: 'Secret Leak Redactor',
      sampleCode:
        'export const NEXT_PUBLIC_STRIPE_KEY = "' +
        'sk_' +
        'live_demo9999888877776666";\nexport const DATABASE_URL = "postgres://admin:SuperSecretPass123@db.example.com:5432/app";'
    });

    initCodeAuditorTool({
      formId: 'tool-nextjs-form',
      inputId: 'tool-nextjs-input',
      sampleBtnId: 'tool-nextjs-sample',
      resultId: 'tool-nextjs-result',
      virtualPath: 'app/actions/billing.ts',
      title: 'Next.js Server Action Audit',
      sampleCode:
        "'use server';\nimport OpenAI from 'openai';\nconst openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });\nexport async function updateCredits(userId: string, prompt: string) {\n  await db.users.update({ where: { id: userId }, data: { credits: 999 } });\n  return openai.chat.completions.create({ model: 'gpt-4o', messages: [{ role: 'user', content: prompt }] });\n}"
    });

    try {
      if (localStorage.getItem(STORAGE_SEEN)) {
        pingTelemetry('returning_visit');
      } else {
        localStorage.setItem(STORAGE_SEEN, '1');
      }
    } catch (_e) {}
  });
})();
