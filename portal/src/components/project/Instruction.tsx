/** (2 Jan 2027) The instruction of a project: each line is one step. One line alone stays a sentence. */
import React from 'react';

/** A number or a dash typed in front of a step is taken off: the page counts the steps. */
export const stepsOf = (note: string) => note.split(/\r?\n/).map((x) => x.replace(/^\s*(?:\d{1,2}[.)]\s+|[-•*]\s+)/, '').trim()).filter(Boolean);
export const Instruction: React.FC<{ note: string; className?: string }> = ({ note, className = '' }) => {
  const steps = stepsOf(note);
  if (!steps.length) return null;
  return (
    <section aria-label="Instruction" className={`rounded-2xl border border-[#d6e4ef] bg-[#f3f8fb] px-5 py-4 ${className}`}>
      <h3 className="text-sm font-semibold text-[#155484]">Instruction</h3>
      {steps.length === 1 ? <p className="mt-1.5 text-sm leading-relaxed text-slate-700 break-words">{steps[0]}</p> : (
        <ol className={`mt-2.5 grid gap-x-10 gap-y-2.5 ${steps.length > 3 ? 'md:grid-cols-2' : ''}`}>{steps.map((s, i) => <li key={i} className="flex gap-3 text-sm leading-relaxed text-slate-700"><span aria-hidden className="mt-px grid place-items-center w-6 h-6 shrink-0 rounded-full bg-[#dbe9f3] text-[#155484] text-xs font-semibold font-figure">{i + 1}</span><span className="min-w-0 break-words pt-px">{s}</span></li>)}</ol>
      )}
    </section>
  );
};
