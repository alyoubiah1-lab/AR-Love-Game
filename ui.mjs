export const $ = id => document.getElementById(id);
export const node = (tag, value, props = {}) => {
  const el = document.createElement(tag);
  Object.assign(el, props);
  if (value != null) el.textContent = value;
  return el;
};
export function button(label, action, props = {}) {
  const el = node('button', label, {type:'button', ...props});
  el.addEventListener('click', action);
  return el;
}
export function group(className, ...children) {
  const el = node('div', null, {className});
  el.append(...children);
  return el;
}
export function label(text, element) {
  const el = node('label', text);
  el.append(element);
  return el;
}
export function form(action, ...children) {
  const el = node('form', null, {className:'stack'});
  const submit = node('button','حفظ',{className:'primary'});
  el.append(...children, submit);
  el.onsubmit = async event => {
    event.preventDefault();
    submit.disabled = true;
    try { await action(new FormData(el)); }
    finally { submit.disabled = false; }
  };
  return el;
}
export function select(options, props = {}) {
  const el = node('select',null,props);
  Object.entries(options).forEach(([value,text]) => el.append(node('option',text,{value})));
  return el;
}
export const dateKey = () => new Date(Date.now() + 10800000).toISOString().slice(0,10);
export const stamp = value => value?.toMillis?.() ?? (typeof value === 'number' ? value : Date.parse(value));
export const time = value => {
  const ms = stamp(value);
  return Number.isFinite(ms) ? new Intl.DateTimeFormat('ar-SA',{dateStyle:'medium',timeStyle:'short',calendar:'gregory',timeZone:'Asia/Riyadh'}).format(ms) : '';
};
