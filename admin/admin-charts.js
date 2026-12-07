const metrics = [
  { key: 'impressions', label: '노출' },
  { key: 'visits', label: '방문' },
  { key: 'actions', label: '행동' },
];
const quantity = new Intl.NumberFormat('ko-KR');
const shortNumber = new Intl.NumberFormat('ko-KR', { notation: 'compact', maximumFractionDigits: 1 });
const stamp = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' });
const chartModels = new WeakMap();
const observer = new ResizeObserver((entries) => {
  for (const { target } of entries) draw(target, chartModels.get(target));
});

function shortDate(value) {
  const [, month, day] = value.split('-');
  return `${Number(month)}/${Number(day)}`;
}

function scale(max) {
  if (max <= 4) return { limit: Math.max(1, max), step: 1 };
  const magnitude = 10 ** Math.floor(Math.log10(max / 4));
  const increment = [1, 2, 5, 10].find((factor) => factor * magnitude >= max / 4);
  const step = increment * magnitude;
  return { limit: Math.ceil(max / step) * step, step };
}

function draw(canvas, model) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height || !model) return;
  const pixelRatio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  const context = canvas.getContext('2d');
  context.scale(pixelRatio, pixelRatio);
  const { days, values, color, limit, step } = model;
  const font = '11px system-ui, sans-serif';
  context.font = font;
  const left = Math.max(22, Math.ceil(context.measureText(shortNumber.format(limit)).width) + 9);
  const top = 15;
  const bottom = height - 28;
  const slot = (width - left - 4) / days.length;
  Object.assign(model, { left, slot });
  const barWidth = Math.min(27, Math.max(4, slot * 0.62));
  const y = (value) => bottom - value / limit * (bottom - top);

  context.textBaseline = 'middle';
  context.textAlign = 'right';
  for (let value = 0; value <= limit; value += step) {
    const line = y(value);
    context.strokeStyle = value === 0 ? '#c5d1e4' : '#e7edf6';
    context.beginPath();
    context.moveTo(left, line);
    context.lineTo(width - 4, line);
    context.stroke();
    context.fillStyle = '#526079';
    context.fillText(shortNumber.format(value), left - 6, line);
  }

  context.textAlign = 'center';
  values.forEach((value, index) => {
    const x = left + (index + 0.5) * slot;
    if (value > 0) {
      const barTop = Math.min(y(value), bottom - 2);
      context.fillStyle = color;
      context.beginPath();
      context.roundRect(x - barWidth / 2, barTop, barWidth, bottom - barTop, [3, 3, 0, 0]);
      context.fill();
      const label = shortNumber.format(value);
      if (context.measureText(label).width + 3 < slot || values[index - 1] == null) {
        context.fillStyle = '#17203a';
        context.fillText(label, x, barTop - 8);
      }
    } else {
      context.fillStyle = value === null ? '#c4cddd' : color;
      context.fillRect(x - (value === null ? 3 : 1.5), bottom - 3, value === null ? 6 : 3, 2);
    }
    const last = index === days.length - 1;
    const interval = slot < 25 ? 3 : slot < 34 ? 2 : 1;
    if (last || (index % interval === 0 && (interval === 1 || days.length - 1 - index >= interval))) {
      context.font = last ? '650 11px system-ui, sans-serif' : font;
      context.fillStyle = last ? '#2248c7' : '#526079';
      context.fillText(shortDate(days[index]), x, bottom + 12);
      context.font = font;
    }
  });
}

function makeChart(metric, channel, days, bounds) {
  const figure = document.createElement('figure');
  figure.className = 'metric';
  const caption = document.createElement('figcaption');
  const name = document.createElement('strong');
  name.textContent = metric.label;
  caption.append(name);
  figure.append(caption);

  const values = channel[metric.key];
  const data = values.filter((value) => value !== null);
  if (!data.length) {
    const empty = document.createElement('p');
    empty.className = 'chart-empty';
    empty.textContent = `${metric.label} 자료 없음`;
    figure.append(empty);
    return figure;
  }

  const total = document.createElement('span');
  total.textContent = `합계 ${quantity.format(data.reduce((sum, value) => sum + value, 0))}`;
  caption.append(total);
  const chart = document.createElement('canvas');
  chart.setAttribute('role', 'img');
  chart.setAttribute('aria-label', `${channel.label} 일별 ${metric.label}. ` + days
    .map((day, index) => `${shortDate(day)} ${values[index] === null ? '자료 없음' : quantity.format(values[index])}`).join(', '));
  const model = { days, values, color: channel.id === 'blog' ? '#3f72d9' : '#547ec7', ...bounds };
  chartModels.set(chart, model);
  const plot = document.createElement('div');
  plot.className = 'chart-plot';
  const detail = document.createElement('p');
  detail.className = 'chart-detail';
  detail.hidden = true;
  function describePoint(event) {
    const index = Math.floor((event.offsetX - model.left) / model.slot);
    if (!Number.isFinite(index) || index < 0 || index >= days.length) {
      detail.hidden = true;
      return;
    }
    detail.textContent = `${shortDate(days[index])} · ${values[index] === null ? '자료 없음' : quantity.format(values[index])}`;
    detail.hidden = false;
  }
  chart.addEventListener('pointermove', describePoint);
  chart.addEventListener('pointerdown', describePoint);
  chart.addEventListener('pointerleave', () => { detail.hidden = true; });
  plot.append(chart, detail);
  figure.append(plot);
  observer.observe(chart);
  return figure;
}

export function clearStatistics(container) {
  for (const chart of container.querySelectorAll('canvas')) observer.unobserve(chart);
  container.replaceChildren();
}

export function renderStatistics({ days, updatedAt, channels, blogSource = {} }, container, range, source) {
  clearStatistics(container);
  range.textContent = `최근 ${days.length}일 · ${shortDate(days[0])}–${shortDate(days.at(-1))} · ${stamp.format(new Date(updatedAt))} 집계`;
  const sourceLabel = {
    live: '팀 저장소 연동', snapshot: '팀 저장소 사본 · 자동 연동 대기',
    stale: '팀 저장소 마지막 확인값 · 갱신 지연', unavailable: '팀 저장소 갱신 지연',
  }[blogSource.status];
  source.hidden = !sourceLabel;
  if (sourceLabel) {
    const collectedAt = blogSource.at ? ` · ${stamp.format(new Date(blogSource.at))} 집계` : '';
    source.textContent = `블로그 노출은 네이버 블로그 순방문자 수입니다. ${sourceLabel}${collectedAt}`;
  }
  const scales = metrics.map(({ key }) => scale(Math.max(0, ...channels.flatMap((channel) => channel[key]).filter((value) => value !== null))));
  for (const channel of channels) {
    const section = document.createElement('section');
    section.className = 'chart-channel';
    const title = document.createElement('h3');
    title.textContent = channel.label;
    section.append(title, ...metrics.map((metric, index) => makeChart(metric, channel, days, scales[index])));
    container.append(section);
  }
}
