'use strict';

const sections = [
  ['무게', 'Weight', '', [
    ['wg', '생두 투입량', 'Green weight', 'g', 120, 'positive'],
    ['wr', '원두 배출량', 'Roasted weight', 'g', 102, 'positive']
  ], [
    ['loss', '무게감소율', 'Weight Loss', '%'],
    ['yield', '로스팅 수율', 'Yield', '%']
  ]],
  ['로스팅 구간', 'Roast Phases', '투입 기준 경과시간을 분:초 또는 초로 입력하세요. / Enter elapsed time as m:ss or seconds.', [
    ['yp', '옐로우 포인트', 'Yellow Point (YP)', '', '3:00', 'time'],
    ['fc', '1차 크랙 시작', 'First Crack (1C)', '', '6:30', 'time'],
    ['drop', '배출', 'Drop', '', '8:00', 'time']
  ], [
    ['dry', '건조 시간', 'Drying Time', 's'],
    ['dryRatio', '건조 비율', 'Drying Ratio', '%'],
    ['maillard', '마이야르 시간', 'Maillard Time', 's'],
    ['maillardRatio', '마이야르 비율', 'Maillard Ratio', '%'],
    ['dt', '발현 시간', 'Development Time (DT)', 's'],
    ['dtr', '발현 비율', 'Development Time Ratio (DTR)', '%']
  ]],
  ['발현 온도', 'Development Temperature', '', [
    ['tfc', '1차 크랙 온도', 'First Crack Temp.', '°C', 185],
    ['tdrop', '배출 온도', 'Drop Temp.', '°C', 195]
  ], [
    ['deltaTemp', '발현 온도 상승량', 'Development Temp. Rise', '°C'],
    ['devRor', '발현 평균 RoR', 'Development Avg. RoR', '°C/min']
  ]],
  ['측정 구간 온도상승률', 'Rate of Rise', '두 측정 시점을 같은 기준에서 입력하세요. / Use the same time origin for both readings.', [
    ['rStart', '측정 시작 시점', 'Start Time (m:ss or s)', '', '0:00', 'time'],
    ['rEnd', '측정 종료 시점', 'End Time (m:ss or s)', '', '0:30', 'time'],
    ['tStart', '측정 시작 온도', 'Start Temp.', '°C', 160],
    ['tEnd', '측정 종료 온도', 'End Temp.', '°C', 166]
  ], [
    ['ror', '구간 평균 RoR', 'Interval Avg. RoR', '°C/min']
  ]],
  ['색도', 'Roast Color', '', [
    ['wb', '홀빈 색도', 'Whole Bean (WB)', '', 60.2, 'nonnegative'],
    ['gb', '분쇄 원두 색도', 'Ground Bean (GB)', '', 76.5, 'nonnegative']
  ], [
    ['color', '색도 차이 (GB − WB)', 'Color Difference', '']
  ]],
  ['부피 및 벌크 밀도', 'Volume & Bulk Density', '밀도는 무게 섹션의 입력값을 사용합니다. / Density uses the weights entered above.', [
    ['vg', '생두 부피', 'Green Volume', 'mL', 180, 'positive'],
    ['vr', '원두 부피', 'Roasted Volume', 'mL', 270, 'positive']
  ], [
    ['volume', '부피증가율', 'Volume Expansion', '%'],
    ['greenDensity', '생두 벌크 밀도', 'Green Bulk Density', 'g/mL', 3],
    ['roastDensity', '원두 벌크 밀도', 'Roasted Bulk Density', 'g/mL', 3],
    ['densityLoss', '밀도감소율', 'Density Loss', '%']
  ]]
];

const fields = sections.flatMap(section => section[3]);
const metrics = sections.flatMap(section => section[4]);
const phases = [['건조', 'Drying', 'dryRatio'], ['마이야르', 'Maillard', 'maillardRatio'], ['발현', 'Development', 'dtr']];
const storageKey = 'mkcr-roast-tools:v1';
const recordPrefix = 'mkcr-roast-tools:record:';

function parse(raw, kind) {
  const value = String(raw ?? '').trim().replace(',', '.');
  if (!value) return {};
  if (kind === 'time' && value.includes(':')) {
    const match = /^(\d+):([0-5]\d(?:\.\d)?)$/.exec(value);
    if (!match) return { error: '분:초 형식으로 입력하세요. / Use m:ss or m:ss.d.' };
    const seconds = Number(match[1]) * 60 + Number(match[2]);
    return Number.isSafeInteger(Math.round(seconds * 10))
      ? { value: seconds } : { error: '시간 범위를 확인하세요. / Time is out of range.' };
  }
  if (!/^[+-]?(?:\d+(?:\.\d)?|\.\d)$/.test(value) || !Number.isSafeInteger(Number(value) * 10)) {
    return { error: '소수점 한 자리까지 입력하세요. / Enter a number with up to one decimal.' };
  }
  const number = Number(value);
  if (kind === 'positive' && number <= 0) return { error: '0보다 커야 합니다. / Must be greater than zero.' };
  if ((kind === 'time' || kind === 'nonnegative') && number < 0) return { error: '0 이상이어야 합니다. / Must be zero or greater.' };
  return { value: number };
}

function calculate(raw) {
  const values = {};
  const errors = {};
  const results = {};
  for (const [id, , , , , kind] of fields) {
    const parsed = parse(raw[id], kind);
    if (parsed.error) errors[id] = parsed.error;
    if (parsed.value !== undefined) values[id] = parsed.value;
  }

  const has = (...ids) => ids.every(id => values[id] !== undefined && !errors[id]);
  const { wg, wr, yp, fc, drop, tfc, tdrop, rStart, rEnd, tStart, tEnd, wb, gb, vg, vr } = values;
  if (yp === 0) errors.yp = '투입 이후여야 합니다. / Must be after charge.';
  if (fc === 0 || (yp !== undefined && fc <= yp)) errors.fc = '옐로우 포인트 이후여야 합니다. / Must be after YP.';
  if (drop === 0 || (fc !== undefined && drop <= fc) || (yp !== undefined && drop <= yp)) {
    errors.drop = '옐로우 포인트와 1차 크랙 이후여야 합니다. / Must be after YP and first crack.';
  }
  if (rStart !== undefined && rEnd <= rStart) errors.rEnd = '시작 시점 이후여야 합니다. / Must be after start time.';

  if (has('wg', 'wr')) {
    results.loss = (wg - wr) / wg * 100;
    results.yield = wr / wg * 100;
  }
  if (has('yp')) results.dry = yp;
  if (has('yp', 'fc')) results.maillard = fc - yp;
  if (has('fc', 'drop')) {
    results.dt = drop - fc;
    results.dtr = results.dt / drop * 100;
  }
  if (has('yp', 'drop')) results.dryRatio = yp / drop * 100;
  if (has('yp', 'fc', 'drop')) results.maillardRatio = results.maillard / drop * 100;
  if (has('tfc', 'tdrop')) {
    results.deltaTemp = tdrop - tfc;
    if (results.dt !== undefined) results.devRor = results.deltaTemp / results.dt * 60;
  }
  if (has('rStart', 'rEnd', 'tStart', 'tEnd')) results.ror = (tEnd - tStart) / (rEnd - rStart) * 60;
  if (has('wb', 'gb')) results.color = gb - wb;
  if (has('vg', 'vr')) results.volume = (vr - vg) / vg * 100;
  if (has('wg', 'vg')) results.greenDensity = wg / vg;
  if (has('wr', 'vr')) results.roastDensity = wr / vr;
  if (results.greenDensity !== undefined && results.roastDensity !== undefined) {
    results.densityLoss = (results.greenDensity - results.roastDensity) / results.greenDensity * 100;
  }
  return { errors, results };
}

function format(value, digits = 1) {
  // Suppress binary floating-point noise around decimal ties and displayed zero.
  const scale = 10 ** digits;
  const magnitude = Number((Math.abs(value) * scale).toPrecision(15));
  const rounded = Math.sign(value) * (Math.round(magnitude) / scale);
  return rounded.toFixed(digits);
}

function init() {
  const byId = id => document.getElementById(id);
  const form = byId('calculator');
  const status = byId('status');
  const manual = byId('manual-copy');
  const history = byId('history-list');
  const historyState = byId('history-state');
  const graph = `
    <div id="phase-graph" hidden>
      <div class="phase-bar" aria-hidden="true">${phases.map(() => '<span></span>').join('')}</div>
      <div class="legend">${phases.map(([ko, en], i) =>
        `<span><i class="key-${i}" aria-hidden="true"></i>${ko} <span lang="en">${en}</span> <b id="phase-${i}"></b></span>`).join('')}</div>
    </div>`;
  form.innerHTML = sections.map(([ko, en, hint, inputs, outputs], i) => `
    <section class="panel" aria-labelledby="section-${i}">
      <h2 id="section-${i}">${ko}<small lang="en">${en}</small></h2>
      ${hint ? `<p class="hint">${hint}</p>` : ''}
      <div class="fields">${inputs.map(([id, name, english, unit, example, kind]) => `
        <div class="field">
          <label for="${id}">${name}${unit ? ` (${unit})` : ''}<small lang="en">${english}</small></label>
          <input id="${id}" type="text" inputmode="${kind === 'time' || !kind ? 'text' : 'decimal'}"
            placeholder="${example}" aria-describedby="error-${id}" maxlength="20">
          <p class="error" id="error-${id}" hidden></p>
        </div>`).join('')}</div>
      <dl class="results">${outputs.map(([id, name, english]) => `
        <div><dt>${name}<small lang="en">${english}</small></dt><dd id="result-${id}">—</dd></div>`).join('')}</dl>
      ${i === 1 ? graph : ''}
    </section>`).join('');

  const read = () => Object.fromEntries(fields.map(([id]) => [id, byId(id).value]));
  const fill = data => {
    for (const [id] of fields) byId(id).value = typeof data[id] === 'string' ? data[id] : '';
  };
  const withUnit = (value, unit, digits) => `${format(value, digits)}${unit ? ' ' + unit : ''}`;

  function render() {
    const { errors, results } = calculate(read());
    for (const [id] of fields) {
      const message = byId(`error-${id}`);
      message.textContent = errors[id] || '';
      message.hidden = !errors[id];
      byId(id).setAttribute('aria-invalid', String(Boolean(errors[id])));
    }
    for (const [id, , , unit, digits] of metrics) {
      byId(`result-${id}`).textContent = results[id] === undefined ? '—' : withUnit(results[id], unit, digits);
    }
    const graphReady = phases.every(([, , id]) => results[id] !== undefined);
    byId('phase-graph').hidden = !graphReady;
    if (graphReady) {
      const bars = form.querySelectorAll('.phase-bar span');
      phases.forEach(([, , id], i) => {
        bars[i].style.width = `${results[id]}%`;
        byId(`phase-${i}`).textContent = withUnit(results[id], '%');
      });
    }
    manual.hidden = true;
    return { errors, results };
  }

  function refreshHistory() {
    const records = [];
    historyState.textContent = '';
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key !== storageKey && !key?.startsWith(recordPrefix)) continue;
        let saved;
        try {
          saved = JSON.parse(localStorage.getItem(key));
        } catch {
          historyState.textContent = '일부 저장 기록을 읽을 수 없습니다. / Some saved records are unavailable.';
          continue;
        }
        const record = key === storageKey ? { data: saved, savedAt: 0 } : saved;
        if (record?.data && typeof record.data === 'object' && Number.isFinite(record.savedAt)) {
          records.push(record);
        }
      }
    } catch {
      historyState.textContent = '저장 기록을 모두 읽을 수 없습니다. / Some or all saved records are unavailable.';
    }
    records.sort((a, b) => b.savedAt - a.savedAt);
    history.replaceChildren();
    historyState.textContent ||= records.length ? '' : '저장된 기록이 없습니다. / No saved records.';
    for (const record of records) {
      const item = document.createElement('li');
      const label = document.createElement('div');
      const date = record.savedAt ? new Date(record.savedAt).toLocaleString('ko-KR') : '이전 저장 기록 / Earlier saved record';
      label.textContent = date;
      const summary = document.createElement('small');
      const { results } = calculate(record.data);
      const preview = [
        ['loss', '무게감소율 / Weight Loss', '%'],
        ['dtr', 'DTR', '%'],
        ['ror', 'RoR', '°C/min'],
        ['deltaTemp', 'ΔT', '°C'],
        ['color', 'GB − WB', ''],
        ['volume', '부피증가율 / Volume Expansion', '%']
      ];
      summary.textContent = preview.filter(([id]) => results[id] !== undefined)
        .map(([id, name, unit]) => `${name} ${withUnit(results[id], unit)}`).join(' · ');
      label.append(summary);
      const load = document.createElement('button');
      load.type = 'button';
      load.textContent = '불러오기 / Load';
      load.setAttribute('aria-label', `${date} 기록 불러오기 / Load record`);
      load.addEventListener('click', () => {
        fill(record.data);
        render();
        status.textContent = '저장 기록을 불러왔습니다. / Saved record loaded.';
        byId(fields[0][0]).focus();
      });
      item.append(label, load);
      history.append(item);
    }
    return records;
  }

  const latest = refreshHistory()[0];
  if (latest) {
    fill(latest.data);
    status.textContent = '최근 저장 기록을 불러왔습니다. / Latest saved record restored.';
  }
  window.addEventListener('storage', event => {
    if (event.key === null || event.key === storageKey || event.key.startsWith(recordPrefix)) refreshHistory();
  });
  render();
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', () => {
    status.textContent = '';
    render();
  });
  byId('example').addEventListener('click', () => {
    fill(Object.fromEntries(fields.map(([id, , , , example]) => [id, String(example)])));
    render();
    status.textContent = '교재 예시를 불러왔습니다. / Textbook example loaded.';
  });
  byId('reset').addEventListener('click', () => {
    fill({});
    render();
    status.textContent = '현재 입력을 초기화했습니다. / Current inputs cleared.';
  });
  byId('save').addEventListener('click', () => {
    const { errors } = render();
    const data = read();
    if (Object.keys(errors).length || !Object.values(data).some(value => value.trim())) {
      status.textContent = '저장할 값을 입력하고 오류를 수정하세요. / Enter values and resolve errors before saving.';
      return;
    }
    try {
      const savedAt = Date.now();
      const key = recordPrefix + savedAt + ':' + Math.random().toString(36).slice(2);
      localStorage.setItem(key, JSON.stringify({ savedAt, data }));
      refreshHistory();
      status.textContent = '이 브라우저에 저장했습니다. / Saved in this browser.';
    } catch {
      status.textContent = '이 브라우저에서 저장할 수 없습니다. / Browser storage unavailable.';
    }
  });
  byId('copy').addEventListener('click', async () => {
    const { errors, results } = render();
    if (Object.keys(errors).length || !Object.keys(results).length) {
      status.textContent = '오류를 수정하고 계산할 값을 입력하세요. / Resolve errors and enter values to calculate.';
      return;
    }
    const lines = metrics.filter(([id]) => results[id] !== undefined)
      .map(([id, ko, en, unit, digits]) => `${ko} / ${en}\t${withUnit(results[id], unit, digits)}`);
    const report = ['MKCR Roast Tools · MK COFFEE ROASTERS', ...lines].join('\n');
    try {
      await navigator.clipboard.writeText(report);
      status.textContent = '결과를 복사했습니다. / Results copied.';
    } catch {
      manual.value = report;
      manual.hidden = false;
      manual.focus();
      manual.select();
      status.textContent = '선택된 결과를 직접 복사하세요. / Copy the selected results manually.';
    }
  });
}

if (typeof module !== 'undefined') module.exports = { calculate, format, parse };
if (typeof document !== 'undefined') init();
