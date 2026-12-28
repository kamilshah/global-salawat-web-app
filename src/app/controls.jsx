import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

export const number = (n) => n.toLocaleString('en-GB');

/** For an action whose own button goes away: the focus goes to the top of the screen, not to nowhere. */
export const focusHeading = () => document.querySelector('main h1')?.focus();

/** Takes a question away by another way than its own buttons. While it is there, nothing under it can have the focus. */
export const takeAway = (change) => { flushSync(change); focusHeading(); };

/** When a question closes, the browser gives the focus back to the button that opened it. If that has gone meanwhile, the focus is nowhere. */
export function keepFocus(dialog) {
  const at = document.activeElement;
  if (!at || at === document.body || dialog.contains(at)) focusHeading();
}

/**
 * A button. off: it does nothing now, but keeps the focus, so that a person using the keyboard is not thrown out of place.
 * once: the second click of a double press does nothing. A held key never presses again.
 */
export function Button({ off = false, once = false, onClick, className, children, ...rest }) {
  return (
    <button type="button" className={className} aria-disabled={off || undefined}
      onKeyDown={(event) => { if (event.repeat && event.key !== 'Tab') event.preventDefault(); }}
      onClick={(event) => { if (off || (once && event.detail > 1)) event.preventDefault(); else onClick?.(event); }} {...rest}>
      {children}
    </button>
  );
}

/** What went wrong or needs to be known, told at once by assistive technology. */
export const Problem = ({ children }) => <p className="note warn" role="alert">{children}</p>;

/** A question on top of the page. Escape and the last button both mean no. more: other answers, { words: action }. off: only no works now. */
export function Ask({ title, children, yes, no, onYes, onNo, more = {}, off = false }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  return (
    <dialog ref={dialog} aria-labelledby="ask" onClose={() => { keepFocus(dialog.current); onNo(); }}>
      <h2 id="ask">{title}</h2>
      {children}
      <div className="row">
        <Button className="primary" off={off} once onClick={onYes}>{yes}</Button>
        {Object.entries(more).map(([words, act]) => <Button key={words} off={off} once onClick={act}>{words}</Button>)}
        <Button onClick={() => dialog.current.close()}>{no}</Button>
      </div>
    </dialog>
  );
}
