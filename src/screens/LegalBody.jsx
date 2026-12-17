import { EFFECTIVE, LEGAL_TEXT } from '../lib/legalText';

function Block({ block }) {
  if (typeof block === 'string') return <p className="mt-2">{block}</p>;
  return (
    <ul className="mt-2 space-y-2 list-disc pl-5">
      {block.map((item) =>
        Array.isArray(item) ? (
          <li key={item[0]}>
            <strong className="text-slate-900">{item[0]}</strong>
            {' — '}
            {item[1]}
          </li>
        ) : (
          <li key={item}>{item}</li>
        ),
      )}
    </ul>
  );
}

export function LegalBody({ page, lang }) {
  return (
    <div className="text-base leading-relaxed text-slate-700">
      <p className="text-sm text-slate-500">
        {lang === 'zh' ? '生效日期：' : 'Effective: '}
        {EFFECTIVE[lang]}
      </p>
      {LEGAL_TEXT[page][lang].map(([heading, ...blocks], index) => (
        <section key={heading || 'intro'} className={index ? 'mt-7' : 'mt-3'}>
          {heading && <h2 className="text-lg font-black text-slate-900">{heading}</h2>}
          {blocks.map((block) => (
            <Block key={typeof block === 'string' ? block : 'list'} block={block} />
          ))}
        </section>
      ))}
    </div>
  );
}
