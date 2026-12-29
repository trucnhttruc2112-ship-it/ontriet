import { icon, escape as h, letters, levels, duration, number, date } from './utils.js';
import { read, write, canPersist } from './storage.js';
import { buildQuestions, eligible, sample, outcome, remainingTime } from './quiz.js';

const main = document.querySelector('main');
const nav = document.querySelector('nav');
const theme = document.querySelector('#theme');
const keys = ['triethoc', 'ktct', 'cnxhkh'];
const counts = [10, 20, 25, 30, 40, 50, 60, 100];
const times = [0, 15, 25, 30, 45, 60, 90];
const themes = ['light', 'dark'];
const routes = [
  ['home', 'Trang chủ', 'home'], ['study', 'Ôn tập', 'book'],
  ['exam', 'Thi thử', 'exam'], ['wrong', 'Câu sai', 'wrong'], ['history', 'Lịch sử', 'history']
];
const presentation = {
  triethoc: ['philosophy', 'purple', 'Thế giới quan, phép biện chứng và chủ nghĩa duy vật lịch sử.'],
  ktct: ['economy', 'blue', 'Hàng hóa, giá trị thặng dư và các quan hệ kinh tế.'],
  cnxhkh: ['society', 'green', 'Giai cấp công nhân và những vấn đề của thời kỳ quá độ.']
};

let catalog = {};
let banks = {};
let focus = [];
let all = new Map();
let failed = [];
let loading = true;
let dataError = false;
let screen = '';
let reviewFilter = 'all';
let configs = {};
let notebook = { subject: '', chapter: '' };
let state = read('work', { active: null, history: [], wrong: {}, recent: {}, result: null });
let modeTheme = read('theme', 'light');
setTheme(themes.includes(modeTheme) ? modeTheme : 'light');

function setTheme(value) {
  modeTheme = value;
  document.documentElement.dataset.theme = value;
  const label = value === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối';
  theme.innerHTML = icon(value === 'dark' ? 'sun' : 'moon');
  theme.title = label;
  theme.setAttribute('aria-label', label);
}

theme.addEventListener('click', () => {
  setTheme(modeTheme === 'dark' ? 'light' : 'dark');
  write('theme', modeTheme);
});

async function getData(name) {
  const response = await fetch(`./data/${name}.json`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

async function load() {
  loading = true;
  dataError = false;
  failed = [];
  render();
  try {
    catalog = await getData('subjects');
    focus = await getData('focus');
    if (keys.some(key => !Array.isArray(catalog[key]?.chapters))) throw new Error('subjects');
    const results = await Promise.allSettled(keys.map(getData));
    banks = {};
    all = new Map();
    keys.forEach((key, i) => {
      const result = results[i];
      if (result.status !== 'fulfilled' || !Array.isArray(result.value)) {
        failed.push(key);
        banks[key] = [];
        return;
      }
      banks[key] = result.value;
      for (const question of result.value) all.set(question.id, question);
    });
    for (const q of focus) all.set(q.id, q);
  } catch {
    dataError = true;
  }
  loading = false;
  if (!dataError) tick();
  render();
}

function persist() {
  const saved = write('work', state);
  if (!saved && !document.querySelector('#storage-warning')) main.insertAdjacentHTML('afterbegin', storageWarning());
}

function storageWarning() {
  return '<p class="notice warning" id="storage-warning" role="status">Trình duyệt không lưu được tiến độ. Dữ liệu hiện tại chỉ có trong phiên này.</p>';
}

function path() {
  const [page, value] = location.hash.slice(1).split('/');
  return [page || 'home', value || ''];
}

function go(url) {
  if (location.hash === '#' + url) render();
  else location.hash = url;
}

function btn(label, action, { type = 'secondary', iconName, value, disabled = false } = {}) {
  return `<button type="button" class="button ${type}" data-action="${action}"${value === undefined ? '' : ` data-value="${h(value)}"`}${disabled ? ' disabled' : ''}>${iconName ? icon(iconName, 17) : ''}${h(label)}</button>`;
}

function link(label, url, type = 'secondary', iconName) {
  return `<a class="button ${type}" href="#${url}">${iconName ? icon(iconName, 17) : ''}${h(label)}</a>`;
}

function header(title, subtitle) {
  return `<div class="page-head"><h1>${h(title)}</h1><p class="subheading">${h(subtitle)}</p></div>`;
}

function stat(label, value, iconName, color = '') {
  return `<div class="stat panel"><span class="stat-icon ${color}">${icon(iconName, 22)}</span><div><strong>${h(value)}</strong><small>${h(label)}</small></div></div>`;
}

function empty(message, iconName = 'inbox') {
  return `<div class="panel empty">${icon(iconName, 25)}<p>${h(message)}</p></div>`;
}

function scale(value) {
  return number.format(value);
}

function highest(history) {
  return history.length ? scale(Math.max(...history.map(entry => entry.score))) : '—';
}

function usable(session) {
  return session && session.items.every(item => all.has(item.id));
}

function render() {
  const [page, value] = path();
  const current = page === 'quiz' ? state.active?.mode : page === 'result' ? state.result?.session.mode : page;
  nav.innerHTML = routes.map(([key, label, symbol]) =>
    `<a href="#${key}"${current === key ? ' aria-current="page"' : ''}>${icon(symbol, 17)}${label}</a>`).join('');
  if (loading) {
    main.innerHTML = '<p class="panel loading" role="status">Đang tải ngân hàng câu hỏi…</p>';
    return;
  }
  if (dataError) {
    main.innerHTML = `<div class="panel padded stack" role="alert"><h1>Không tải được dữ liệu</h1><p>Hãy thử tải lại. Khi chạy trên máy, mở trang qua máy chủ HTTP theo hướng dẫn trong README.</p><div>${btn('Tải lại dữ liệu', 'reload', {type:'primary', iconName:'reset'})}</div></div>`;
    return;
  }
  const warning = failed.length ? `<div class="notice warning" role="alert"><span>Không tải được ngân hàng môn ${h(failed.map(key => catalog[key].name).join(', '))}.</span>${btn('Tải lại dữ liệu', 'reload')}</div>` : '';
  let content;
  if (page === 'study' || page === 'exam') content = setup(page, value);
  else if (page === 'quiz') content = quiz();
  else if (page === 'result') content = result();
  else if (page === 'wrong') content = wrongBook();
  else if (page === 'history') content = history();
  else content = home();
  main.innerHTML = (canPersist() ? '' : storageWarning()) + warning + content;
  if (screen !== page) {
    screen = page;
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
  updateClock();
}

const art = `<svg class="hero-art" viewBox="0 0 388 286" fill="none" aria-hidden="true">
  <circle cx="207" cy="139" r="103" fill="#5345a2" opacity=".52"/>
  <circle cx="207" cy="139" r="121" stroke="#9184de" stroke-dasharray="4 8" opacity=".65"/>
  <path d="M54 190h19m-9.5-9.5v19M320 66h14m-7-7v14M302 219h18m-9-9v18" stroke="#a99af4" stroke-width="2" stroke-linecap="round"/>
  <circle cx="89" cy="81" r="4" fill="#c0afff"/><circle cx="315" cy="133" r="3" fill="#fff"/>
  <rect x="151" y="45" width="121" height="177" rx="13" transform="rotate(15 151 45)" fill="#8772eb"/>
  <rect x="108" y="69" width="123" height="170" rx="13" transform="rotate(-13 108 69)" fill="#6553c1" stroke="#aa98fc"/>
  <g transform="rotate(-8 195 140)">
    <rect x="129" y="49" width="138" height="182" rx="14" fill="#faf8ff"/>
    <rect x="149" y="70" width="98" height="47" rx="8" fill="#e8e1ff"/>
    <path d="M198 84c-6-4-12-4-17-2v19c5-2 11-2 17 2 6-4 12-4 17-2V82c-5-2-11-2-17 2Zm0 0v19" stroke="#6b54db" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M170 135h65m-65 8h42m-42 17h65m-65 8h48m-48 17h65m-65 8h30" stroke="#c6b9f0" stroke-width="3" stroke-linecap="round"/>
    <rect x="148" y="133" width="13" height="13" rx="4" fill="#a08aee"/>
    <path d="m151 140 2.5 2.5 5-6" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="148" y="158" width="13" height="13" rx="4" fill="#ece6ff"/>
    <rect x="148" y="183" width="13" height="13" rx="4" fill="#ece6ff"/>
  </g>
  <rect x="246" y="167" width="53" height="53" rx="15" transform="rotate(9 246 167)" fill="#a894ff"/>
  <path d="m257 194 7 8 17-14" stroke="white" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

function home() {
  const active = state.active;
  const attempts = state.history;
  return `
    ${active ? `<div class="notice"><span>${icon('clock', 17)} Bạn có bài đang làm ở môn ${h(catalog[active.subject].name)}.</span>${link('Tiếp tục', 'quiz', 'soft-button', 'arrow')}</div>` : ''}
    <section class="hero">
      <div class="hero-copy">
        <h1>Ôn Thi Lý Luận<span>Chính Trị</span></h1>
        <p>Ôn theo từng chương, thi thử có bấm giờ và luyện lại câu sai với giải thích và trang tham chiếu trong giáo trình.</p>
        <div class="actions">${link('Bắt đầu ôn tập', 'study', 'primary', 'play')}${link('Thi thử', 'exam', 'secondary', 'clock')}</div>
      </div>${art}
    </section>
    <div class="stats" aria-label="Tổng quan học tập">
      ${stat('Câu hỏi', scale(all.size), 'layers')}
      ${stat('Môn học', keys.length, 'book', 'blue')}
      ${stat('Lượt làm bài', scale(attempts.length), 'chart', 'green')}
      ${stat('Điểm cao nhất', highest(attempts), 'trophy', 'amber')}
    </div>
    <section class="section">
      <div class="section-head"><div><h2>Môn học</h2><p class="subheading small">Chọn môn để ôn theo chương hoặc thiết lập đề thi thử.</p></div></div>
      <div class="subjects">${keys.map(key => {
        const item = catalog[key];
        const [symbol, color, description] = presentation[key];
        const entries = attempts.filter(entry => entry.subject === key);
        return `<article class="subject panel ${color}">
          <span class="subject-icon ${color}">${icon(symbol, 25)}</span>
          <h3>${h(item.name)}</h3><p class="subject-description">${description}</p>
          <div class="subject-meta"><span class="tag">${icon('book', 14)} ${item.chapters.length} chương</span><span class="tag accent">${icon('layers', 14)} ${scale(banks[key].length)} câu hỏi</span></div>
          <div class="subject-data"><div><strong>${scale(entries.length)}</strong>Lượt làm bài</div><div><strong>${highest(entries)}</strong>Điểm cao nhất</div></div>
          ${link('Bắt đầu', 'study/' + key, 'soft-button', 'arrow')}
        </article>`;
      }).join('')}</div>
    </section>
    <section class="section">
      <h2>Luyện trọng tâm</h2>
      <div class="subjects">${keys.map(key => btn(catalog[key].name + ' · ' + focus.filter(q => q.subject === key).length + ' câu', 'focus', {value:key, iconName:'book'})).join('')}</div>
    </section>
    <section class="section">
      <div class="section-head"><h2>Hoạt động gần đây</h2><a class="section-link" href="#history">Xem lịch sử ${icon('arrow', 16)}</a></div>
      ${historyList(attempts.slice(0, 3))}
    </section>`;
}

function chapterName(key, id) {
  return catalog[key].chapters.find(ch => ch.id === id)?.name || String(id);
}

function defaultConfig(mode, subject) {
  return { subject, chapters: catalog[subject].chapters.map(ch => ch.id), count: 40,
    difficulty: 'mixed', minutes: mode === 'exam' ? 45 : 0, mode, shuffle: true };
}

function options(entries, selected) {
  return entries.map(([value, label]) => `<option value="${h(value)}"${value === selected ? ' selected' : ''}>${h(label)}</option>`).join('');
}

function setup(mode, selected) {
  const old = configs[mode];
  if (!old || (keys.includes(selected) && selected !== old.subject)) {
    configs[mode] = { ...old, ...defaultConfig(mode, keys.includes(selected) ? selected : (old?.subject || keys[0])) };
  }
  const cfg = configs[mode];
  const subject = catalog[cfg.subject];
  const allSelected = cfg.chapters.length === subject.chapters.length;
  const available = eligible(banks[cfg.subject], cfg).length;
  const smallSet = available > 0 && available < counts[0] ? [available] : [];
  const choices = [...new Set([...counts, cfg.count, ...smallSet])].sort((a,b) => a - b);
  const maxChoice = choices.filter(count => count <= available).at(-1);
  const tooFew = cfg.count > available;
  return `
    ${header(mode === 'study' ? 'Thiết lập ôn tập' : 'Thiết lập thi thử', mode === 'study' ? 'Xem kết quả và giải thích ngay sau mỗi câu.' : 'Làm đề ngẫu nhiên và xem đáp án sau khi nộp bài.')}
    <div class="layout">
      <form class="panel padded stack" id="settings">
        ${mode === 'exam' ? btn('Chọn nhanh: 25 câu · 25 phút', 'exam-25', {iconName:'clock'}) : ''}
        <div class="field-grid">
          <label><span class="field-label">Môn học</span><select name="subject">${options(keys.map(key => [key, catalog[key].name]), cfg.subject)}</select></label>
          <label><span class="field-label">Chế độ làm bài</span><select name="mode">${options([['study','Ôn tập'],['exam','Thi thử']], mode)}</select></label>
        </div>
        <fieldset>
          <legend>Chương</legend>
          <div class="checklist">
            <label class="check-row"><input type="checkbox" name="all"${allSelected ? ' checked' : ''}><strong>Tất cả chương</strong></label>
            ${subject.chapters.map(ch => `<label class="check-row"><input type="checkbox" name="chapter" value="${ch.id}"${cfg.chapters.includes(ch.id) ? ' checked' : ''}><span><strong>Chương ${ch.id}</strong> · ${h(ch.name)}</span><small>${eligible(banks[cfg.subject], {...cfg, chapters: [ch.id]}).length} câu</small></label>`).join('')}
          </div>
        </fieldset>
        <div class="field-grid">
          <label><span class="field-label">Số câu hỏi</span><select name="count">${options(choices.map(count => [count, count + ' câu']), cfg.count)}</select></label>
          <label><span class="field-label">Độ khó</span><select name="difficulty">${options([['mixed','Hỗn hợp'], ...Object.entries(levels)], cfg.difficulty)}</select></label>
          <label><span class="field-label">Thời gian</span><select name="minutes">${options(times.map(time => [time, time ? time + ' phút' : 'Không giới hạn']), cfg.minutes)}</select></label>
          <label><span class="field-label">Phương án</span><span class="check-row"><input type="checkbox" name="shuffle"${cfg.shuffle ? ' checked' : ''}>Xáo trộn đáp án</span></label>
        </div>
      </form>
      <aside class="panel padded summary-box">
        <h2>Đề của bạn</h2>
        <p class="muted"><strong class="available">${available}</strong><br>Câu hỏi khả dụng</p>
        ${tooFew ? `<p class="notice warning small" role="status">${available ? `Bộ lọc có ${available} câu. Hãy giảm số lượng hoặc mở rộng bộ lọc.` : 'Không có câu hỏi phù hợp với bộ lọc.'}</p>` : ''}
        ${tooFew && maxChoice ? btn('Chọn ' + maxChoice + ' câu', 'adjust', {value:maxChoice}) : ''}
        ${btn(mode === 'study' ? 'Bắt đầu ôn tập' : 'Bắt đầu thi thử','start',{type:'primary',iconName:'play',disabled:tooFew})}
        ${mode === 'study' ? `<div class="stack">
          ${btn('Luyện toàn bộ · ' + scale(available) + ' câu', 'study-all', {iconName:'layers',disabled:!available})}
          <p class="muted small">Làm hết các câu theo chương và độ khó đã chọn, không giới hạn thời gian.</p>
        </div>` : ''}
      </aside>
    </div>`;
}

function quiz() {
  const session = state.active;
  if (!session) return header('Bài đang làm', 'Bạn chưa có bài đang làm.') + link('Chọn môn học', 'study', 'primary');
  if (!usable(session)) return header('Không mở được bài đang làm', 'Một số câu trong bài hiện không tải được.') +
    `<div class="actions">${btn('Tải lại dữ liệu', 'reload', {type:'primary'})}${link('Về trang chủ', 'home')}</div>`;
  const item = session.items[session.index];
  const question = all.get(item.id);
  const practice = session.mode === 'study';
  const answered = Object.keys(session.answers).length;
  const graded = practice && session.answers[item.id] !== undefined;
  const flagged = !!session.flags[item.id];
  const last = session.index === session.items.length - 1;
  const running = practice ? outcome(session, all) : null;
  return `
    <div class="section-head working">
      <div><a class="section-link" href="#home">${icon('back', 16)} Trang chủ</a><h1>${h(catalog[session.subject].name)}</h1><p class="subheading small">${item.id.startsWith('focus-') ? 'Luyện trọng tâm' : practice ? 'Ôn tập' : 'Thi thử'}</p></div>
      <div class="timer" id="timer">${icon('clock', 19)} <span id="clock-text"></span></div>
    </div>
    <div class="progress-label"><span>Đã trả lời ${answered}/${session.items.length} câu</span>${running ? `<span>${running.correct} đúng · ${running.wrong} sai</span>` : ''}</div>
    ${bar(answered, session.items.length)}
    <div class="layout section">
      <section class="panel padded question-card">
        <div class="subject-meta"><span class="tag accent">Câu ${session.index + 1}/${session.items.length}</span><span class="tag">Chương ${question.chapter}</span><span class="tag">${levels[question.difficulty]}</span></div>
        <h2 id="question-title" tabindex="-1">${h(question.question)}</h2>
        <div class="options" aria-label="Phương án trả lời">${answerOptions(question, item.order, session.answers[item.id], graded, false)}</div>
        ${graded ? explain(question, session.answers[item.id]) : ''}
        <div class="question-actions">
          ${btn('Câu trước', 'index', {value:session.index - 1, iconName:'back', disabled:session.index === 0})}
          ${btn(flagged ? 'Bỏ đánh dấu' : 'Đánh dấu', 'flag', {type:flagged ? 'soft-button' : 'secondary', iconName:'flag'})}
          ${last ? btn(practice ? 'Xem kết quả' : 'Nộp bài', 'submit', {type:'primary',iconName:'check'}) :
            btn('Câu tiếp', 'index', {type:'primary', iconName:'arrow', value:session.index + 1})}
        </div>
      </section>
      <aside class="panel padded navigator">
        <h3>Điều hướng câu hỏi</h3>
        <div class="number-grid">${session.items.map(({id}, index) => {
          const answer = session.answers[id];
          const status = answer === undefined ? '' : practice ? (answer === all.get(id).correctAnswer ? 'right' : 'miss') : 'answered';
          return `<button type="button" data-action="index" data-value="${index}" class="${status} ${session.flags[id] ? 'flagged' : ''}" aria-label="Câu ${index + 1}${answer === undefined ? ', chưa trả lời' : ', đã trả lời'}${session.flags[id] ? ', đã đánh dấu' : ''}"${index === session.index ? ' aria-current="step"' : ''}>${index + 1}</button>`;
        }).join('')}</div>
        <div class="legend"><span><i class="dot"></i>Chưa trả lời</span><span><i class="dot answered"></i>Đã trả lời</span><span><i class="dot flagged"></i>Đã đánh dấu</span></div>
        ${btn(practice ? 'Kết thúc ôn tập' : 'Nộp bài', 'submit', {type:'primary',iconName:'check'})}
      </aside>
    </div>`;
}

function bar(value, total) {
  const percent = total ? Math.round(value / total * 100) : 0;
  return `<div class="progress" role="progressbar" aria-label="Tiến độ" aria-valuenow="${percent}"><span style="width:${percent}%"></span></div>`;
}

function answerOptions(q, order, answer, graded, readonly) {
  return order.map((index, position) => {
    const selected = answer === index;
    const correct = graded && index === q.correctAnswer;
    const incorrect = graded && selected && !correct;
    const stateClass = correct ? 'correct' : incorrect ? 'incorrect' : selected ? 'selected' : '';
    const body = `<span class="option-key">${letters[position]}</span><span>${h(q.options[index])}</span>${correct ? icon('check', 18) : incorrect ? icon('cross', 18) : ''}`;
    return readonly ? `<div class="option ${stateClass}">${body}</div>` :
      `<button type="button" class="option ${stateClass}" data-action="answer" data-value="${index}" aria-pressed="${selected}"${graded ? ' disabled' : ''}>${body}</button>`;
  }).join('');
}

function explain(q, answer) {
  const status = answer === undefined ? 'Chưa trả lời' : answer === q.correctAnswer ? 'Trả lời đúng' : 'Trả lời sai';
  const { pdfPage, printedPage } = q.source;
  return `<div class="explanation" role="status"><p><strong>${status} · Đáp án đúng</strong> — ${h(q.options[q.correctAnswer])}</p><p>${h(q.explanation)}</p><p class="small muted">${q.chapter ? 'Chương ' + q.chapter : 'Trọng tâm'} · ${h(q.topic)} · ${!q.chapter ? 'Bộ trọng tâm' : q.source.file ? h(q.source.file) + ' · Trang ' + q.source.filePage : 'Trang PDF ' + pdfPage}${printedPage === null ? '' : ` · Trang in ${printedPage}`}</p></div>`;
}

function reviewItem(q, index, order, answer, label = '') {
  return `<details class="panel review-item"><summary>${label}${index === null ? '' : `Câu ${index + 1}. `}${h(q.question)}</summary>
    <div class="options">${answerOptions(q, order, answer, true, true)}</div>${explain(q, answer)}</details>`;
}

function result() {
  const result = state.result;
  if (!result) return header('Kết quả', 'Bạn chưa có bài đã nộp.') + link('Thi thử', 'exam', 'primary');
  const { entry, session } = result;
  const subject = catalog[entry.subject];
  const rows = usable(session) ? session.items.map((item, i) => ({...item, i, q:all.get(item.id), answer:session.answers[item.id]})) : [];
  const wrongOnly = rows.filter(row => row.answer !== undefined && row.answer !== row.q.correctAnswer);
  const marked = rows.filter(row => session.flags[row.id]);
  const shown = reviewFilter === 'wrong' ? wrongOnly : reviewFilter === 'marked' ? marked : rows;
  return `
    <div class="panel padded result-hero">
      <div><h1>Kết quả ${session.mode === 'exam' ? 'thi thử' : 'ôn tập'}</h1><p class="subheading">${h(subject.name)} · ${date.format(entry.end)}${entry.expired ? ' · Đã tự động nộp khi hết giờ' : ''}</p></div>
      <div class="big-score">${scale(entry.score)} <small>/ 10</small></div>
    </div>
    <div class="stats">
      ${stat('Đúng', entry.correct, 'check', 'green')}
      ${stat('Sai', entry.wrong, 'cross')}
      ${stat('Chưa trả lời', entry.unanswered, 'exam', 'amber')}
      ${stat('Thời gian', duration(entry.elapsed), 'clock', 'blue')}
    </div>
    <div class="panel padded section stack">
      <div><h2>Kết quả theo chương</h2><p class="subheading small">Tỷ lệ chính xác ${scale(entry.correct / entry.total * 100)}% trên tổng số câu.</p></div>
      ${Object.entries(entry.chapters).map(([id, ch]) => `<div class="chapter-result">
        <strong>Chương ${id} · ${h(chapterName(entry.subject, Number(id)))}</strong>
        <p class="small muted">${ch.correct}/${ch.total} đúng · ${ch.wrong} sai · ${ch.unanswered} chưa trả lời</p>${bar(ch.correct,ch.total)}
      </div>`).join('')}
      <div class="actions">${btn('Làm lại đề', 'retry', {type:'primary',iconName:'reset',disabled:!rows.length})}
        ${btn('Tạo đề mới', 'new', {iconName:'exam'})}
        ${btn('Luyện câu sai', 'retry-wrong', {iconName:'wrong',disabled:!wrongOnly.length})}</div>
    </div>
    <section class="section">
      <div class="section-head"><h2>Xem lại bài</h2>
        <label><span class="visually-hidden">Lọc câu xem lại</span><select name="review-filter">${options([['all','Tất cả câu'],['wrong','Chỉ xem câu sai'],['marked','Câu đã đánh dấu']],reviewFilter)}</select></label>
      </div>
      <div class="list">${shown.map(({q,i,order,answer}) => reviewItem(q,i,order,answer)).join('') ||
        empty(rows.length ? 'Bài này không có câu phù hợp bộ lọc.' : 'Ngân hàng câu hỏi hiện không tải được.')}</div>
    </section>`;
}

function bookRows() {
  return Object.entries(state.wrong).filter(([id]) => all.has(id)).map(([id, entry]) => ({ ...entry, q: all.get(id) }))
    .filter(({q}) => (!notebook.subject || q.subject === notebook.subject) && (!notebook.chapter || q.chapter === Number(notebook.chapter)))
    .sort((a, b) => b.updated - a.updated);
}

function wrongBook() {
  const subjects = notebook.subject ? catalog[notebook.subject].chapters : [];
  const rows = bookRows();
  const subjectsToTrain = new Set(rows.filter(row => !row.mastered).map(row => row.q.subject));
  return `
    ${header('Sổ tay câu sai', 'Xem lại các câu trả lời sai và luyện những câu bạn chưa ghi nhớ.')}
    <div class="filters">
      <label><span class="field-label">Môn học</span><select name="book-subject">${options([['','Tất cả môn'],...keys.map(key => [key,catalog[key].name])],notebook.subject)}</select></label>
      <label><span class="field-label">Chương</span><select name="book-chapter"${subjects.length ? '' : ' disabled'}>${options([['','Tất cả chương'],...subjects.map(ch => [String(ch.id), `Chương ${ch.id} · ${ch.name}`])],notebook.chapter)}</select></label>
    </div>
    <div class="section-head" style="flex-wrap:wrap">
      <h2>${rows.length} câu đã lưu</h2>
      ${subjectsToTrain.size === 1 ? btn('Luyện câu sai', 'book-train',{type:'primary',iconName:'play'}) : ''}
      ${Object.keys(state.wrong).length ? btn('Xóa hết câu sai', 'clear-wrong', {type:'secondary'}) : ''}
    </div>
    ${subjectsToTrain.size > 1 ? '<p class="notice small">Chọn một môn để luyện lại nhóm câu sai.</p>' : ''}
    <div class="list">${rows.map(({q, answer, mastered, misses}) => `<article class="panel padded">
      <div class="section-head"><p class="small muted">${h(catalog[q.subject].name)} · ${q.chapter ? 'Chương ' + q.chapter : 'Trọng tâm'} · Sai ${misses} lần</p>${mastered ? '<span class="tag accent">Đã ghi nhớ</span>' : ''}</div>
      <details class="review-item"><summary>${h(q.question)}</summary><div class="options">${answerOptions(q,[0,1,2,3],answer,true,true)}</div>${explain(q,answer)}</details>
      <div class="actions">${btn(mastered ? 'Bỏ ghi nhớ' : 'Đã ghi nhớ', 'master',{value:q.id,iconName:'check'})}
        ${btn('Xóa câu', 'delete',{value:q.id,type:'danger',iconName:'cross'})}</div>
    </article>`).join('') || empty('Chưa có câu sai trong bộ lọc này.', 'wrong')}</div>`;
}

function historyList(entries) {
  return entries.length ? `<div class="list">${entries.map(entry => `<article class="panel list-item">
    <div><h3>${h(catalog[entry.subject].name)}</h3><p class="small muted">${date.format(entry.end)} · ${entry.mode === 'exam' ? 'Thi thử' : 'Ôn tập'} · ${entry.correct}/${entry.total} đúng · ${duration(entry.elapsed)}</p></div>
    <strong class="score">${scale(entry.score)}/10</strong>
  </article>`).join('')}</div>` : empty('Chưa có bài làm. Kết quả sẽ xuất hiện sau khi bạn nộp bài.', 'history');
}

function history() {
  const entries = state.history;
  const average = entries.reduce((sum,e) => sum + e.score,0) / entries.length;
  return `${header('Lịch sử làm bài', 'Theo dõi các bài đã nộp trên trình duyệt này.')}
    <div class="stats">
      ${stat('Lượt làm bài', scale(entries.length), 'exam')}
      ${stat('Điểm trung bình', entries.length ? scale(average) : '—', 'trend','blue')}
      ${stat('Điểm cao nhất', highest(entries), 'trophy','amber')}
      ${stat('Câu đã trả lời', scale(entries.reduce((sum,e) => sum + e.correct + e.wrong,0)), 'layers','green')}
    </div>
    <section class="section stack"><h2>Bài đã nộp</h2>${historyList(entries)}</section>`;
}

function updateClock(now = Date.now()) {
  const node = document.querySelector('#clock-text');
  const session = state.active;
  if (!node || !session) return;
  const remaining = remainingTime(session, now);
  const label = session.deadline === null ? 'Đã làm ' + duration(now - session.started) : duration(Math.ceil(remaining / 1000) * 1000);
  if (node.textContent !== label) node.textContent = label;
  node.parentElement.classList.toggle('urgent', remaining <= 60_000);
}

function tick() {
  if (loading || dataError || !usable(state.active)) return;
  const now = Date.now();
  if (remainingTime(state.active, now) === 0) finish(true, now);
  else updateClock(now);
}

function begin(cfg, items) {
  const start = () => {
    const started = Date.now();
    state.active = { subject:cfg.subject, mode:cfg.mode, cfg:{...cfg}, items, started,
      deadline:cfg.minutes ? started + cfg.minutes * 60000 : null, index:0, answers:{}, flags:{} };
    state.recent[cfg.subject] = items.map(item => item.id);
    persist();
    go('quiz');
  };
  if (state.active) confirmAction('Thay bài đang làm?', 'Nếu bắt đầu bài mới, tiến độ của bài đang làm sẽ bị bỏ.', 'Bắt đầu bài mới', start);
  else start();
}

function startRandom(cfg) {
  const pool = eligible(banks[cfg.subject], cfg);
  if (pool.length < cfg.count) {
    configs[cfg.mode] = cfg;
    go(cfg.mode + '/' + cfg.subject);
    return;
  }
  const chosen = sample(pool, cfg.count, state.recent[cfg.subject]);
  begin(cfg, buildQuestions(chosen, cfg.shuffle));
}

function startPractice(questions) {
  if (!questions.length) return;
  const cfg = { ...defaultConfig('study', questions[0].subject), count: questions.length };
  begin(cfg, buildQuestions(sample(questions, questions.length), true));
}

function finish(expired = false, now = Date.now()) {
  const session = state.active;
  if (!usable(session)) return;
  const entry = { ...outcome(session, all, now), subject:session.subject, mode:session.mode,
    expired:expired || remainingTime(session, now) === 0 };
  if (session.mode === 'exam') {
    for (const [id, answer] of Object.entries(session.answers)) saveMiss(id, answer, entry.end);
  }
  state.history.unshift(entry);
  state.result = { entry, session };
  state.active = null;
  reviewFilter = 'all';
  document.querySelector('dialog[open]')?.close();
  persist();
  go('result');
}

function saveMiss(id, answer, updated) {
  if (answer === all.get(id).correctAnswer) return;
  state.wrong[id] = { answer, misses:(state.wrong[id]?.misses || 0) + 1, mastered:false, updated };
}

function confirmAction(title, message, label, onConfirm) {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby', 'confirm-title');
  dialog.innerHTML = `<form method="dialog"><h2 id="confirm-title">${h(title)}</h2><p class="subheading">${h(message)}</p>
    <div class="actions"><button class="button secondary" value="cancel" autofocus>Quay lại</button><button class="button primary" value="confirm">${h(label)}</button></div></form>`;
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (dialog.returnValue === 'confirm') onConfirm();
  }, { once:true });
  main.append(dialog);
  dialog.showModal();
}

function submit() {
  const session = state.active;
  const left = session.items.length - Object.keys(session.answers).length;
  if (left) {
    confirmAction('Vẫn còn câu chưa trả lời', `Bạn còn ${left} câu chưa trả lời. Bạn muốn nộp bài ngay?`, 'Nộp bài', () => finish());
  } else finish();
}

function focusControl(action, value) {
  const controls = [...main.querySelectorAll(`[data-action="${action}"]`)];
  (controls.find(node => value === undefined || node.dataset.value === String(value)) || main).focus({ preventScroll:true });
}

main.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const {action,value} = button.dataset;
  const [page] = path();
  const session = state.active;
  if (action === 'reload') return void load();
  if (page === 'quiz' && session && remainingTime(session) === 0) return void tick();
  switch (action) {
    case 'focus':
      startPractice(focus.filter(q => q.subject === value));
      break;
    case 'exam-25':
      Object.assign(configs.exam, {count:25, minutes:25});
      render();
      break;
    case 'adjust':
      configs[page].count = Number(value);
      render();
      main.querySelector('[name=count]')?.focus();
      break;
    case 'study-all': {
      const cfg = configs.study;
      const count = eligible(banks[cfg.subject], cfg).length;
      if (count) startRandom({ ...cfg, count, minutes:0 });
      break;
    }
    case 'start':
      startRandom(configs[page]);
      break;
    case 'index':
      if (!session || Number(value) < 0 || Number(value) >= session.items.length) break;
      session.index = Number(value);
      persist();
      render();
      main.querySelector('#question-title')?.focus();
      break;
    case 'answer': {
      if (!session) break;
      const id = session.items[session.index].id;
      if (session.mode === 'study' && session.answers[id] !== undefined) break;
      session.answers[id] = Number(value);
      if (session.mode === 'study') saveMiss(id, session.answers[id], Date.now());
      persist();
      render();
      if (session.mode === 'study') {
        const explanation = main.querySelector('.explanation');
        explanation.tabIndex = -1;
        explanation.focus({preventScroll:true});
      } else focusControl(action, value);
      break;
    }
    case 'flag': {
      if (!session) break;
      const id = session.items[session.index].id;
      session.flags[id] = !session.flags[id];
      persist();
      render();
      focusControl(action);
      break;
    }
    case 'submit':
      if (session) submit();
      break;
    case 'retry':
      begin(state.result.session.cfg, state.result.session.items);
      break;
    case 'new': {
      const cfg = state.result.session.cfg;
      startRandom(cfg);
      break;
    }
    case 'retry-wrong': {
      const result = state.result.session;
      startPractice(result.items.map(({id}) => all.get(id)).filter(q => {
        const answer = result.answers[q.id];
        return answer !== undefined && answer !== q.correctAnswer;
      }));
      break;
    }
    case 'master':
      state.wrong[value].mastered = !state.wrong[value].mastered;
      persist();
      render();
      focusControl(action, value);
      break;
    case 'clear-wrong':
      confirmAction('Xóa hết câu sai?', `Bạn sẽ xóa ${Object.keys(state.wrong).length} câu của tất cả các môn, kể cả câu đã ghi nhớ và câu đang bị ẩn bởi bộ lọc. Lịch sử làm bài vẫn được giữ.`, 'Xóa hết', () => {
        state.wrong = {};
        persist();
        render();
      });
      break;
    case 'delete':
      confirmAction('Xóa câu khỏi sổ tay?', 'Câu hỏi vẫn còn trong ngân hàng câu hỏi của môn học.', 'Xóa câu', () => {
        delete state.wrong[value];
        persist();
        render();
      });
      break;
    case 'book-train':
      startPractice(bookRows().filter(row => !row.mastered).map(row => row.q));
      break;
  }
});

main.addEventListener('submit', event => {
  if (event.target.id === 'settings') event.preventDefault();
});

main.addEventListener('change', event => {
  const {name, value, checked} = event.target;
  const [page] = path();
  if (name === 'review-filter') {
    reviewFilter = value;
  } else if (name === 'book-subject' || name === 'book-chapter') {
    if (name === 'book-subject') notebook = {subject:value, chapter:''};
    else notebook.chapter = value;
  } else {
    const cfg = configs[page];
    if (!cfg) return;
    if (name === 'mode') {
      configs[value] = { ...cfg, mode:value, minutes:value === 'exam' ? 45 : 0 };
      go(value + '/' + cfg.subject);
      return;
    }
    if (name === 'subject') {
      configs[page] = {...cfg, subject:value, chapters:catalog[value].chapters.map(ch => ch.id)};
      historyReplace(page + '/' + value);
    } else if (name === 'all') {
      cfg.chapters = checked ? catalog[cfg.subject].chapters.map(ch => ch.id) : [];
    } else if (name === 'chapter') {
      cfg.chapters = [...main.querySelectorAll('[name=chapter]:checked')].map(input => Number(input.value));
    } else if (name === 'shuffle') cfg.shuffle = checked;
    else if (name === 'count' || name === 'minutes') cfg[name] = Number(value);
    else if (name === 'difficulty') cfg.difficulty = value;
  }
  render();
  main.querySelector(name === 'chapter' ? `[name=chapter][value="${value}"]` : `[name="${name}"]`)?.focus({preventScroll:true});
});

function historyReplace(route) {
  window.history.replaceState(null, '', '#' + route);
}

window.addEventListener('hashchange', render);
document.addEventListener('visibilitychange', tick);
setInterval(tick, 250);
load();
