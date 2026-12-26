import React from 'react';

interface FilterCardProps {
  /** Look of the card (background, border, text colour) */
  className: string;
  /** True while the table below shows only this card's rows */
  active: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}

/** A summary card that filters the table below it. */
export const FilterCard: React.FC<FilterCardProps> = ({ className, active, onClick, title, children }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    title={title}
    className={`${className} rounded-2xl p-4 w-full flex flex-col justify-between items-stretch text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#155484]/50 ${
      active ? '!border-[#155484] !bg-[#f3f8fc]' : 'shadow-2xs hover:!border-[#9dbdd4]'
    }`}
  >
    {children}
  </button>
);

/** After a card is clicked: bring the filter bar and table into view when they are mostly below the screen. */
export const revealTable = (el: HTMLElement | null) => {
  if (!el || el.getBoundingClientRect().top < window.innerHeight * 0.6) return;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
};
