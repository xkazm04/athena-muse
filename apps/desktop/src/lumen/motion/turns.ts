// What is done when, while one page gives way to the next. The first picture of a page is drawn from what is held, then
// its parts come in, and only when it stands is the rest done, one thing a picture: reads that renew what is shown
// already, and whatever nobody waits for. So nothing takes the window's time from what moves.
//
//   afterStanding(run)   does `run` once no page is on its way; at once when none is. Answers how it is called off.
//
// Who changes the page says so (passage.tsx): `pageGoes` when another one is wanted, `pageComes` when it was put there.
// A page wanted meanwhile begins anew, and what waited goes on waiting for that one: a page that goes calls off what is
// its own (an effect that returns what `afterStanding` answered), and what belongs to everybody is done later.
// Where nothing moves (calm, a browser without animations, a test) a page stands in the moment it is there.

type Run = () => void;

let change = 0;
let moving = false;
let timer: ReturnType<typeof setTimeout> | undefined;
/** The next one that waits has its picture already. */
let called = false;
const waiting = new Set<{ run: Run }>();

function begin(): number {
  clearTimeout(timer);
  moving = true;
  return ++change;
}

function stand(which: number): void {
  if (which !== change) return;
  moving = false;
  next();
}

/** Another page is wanted. Answers what says that it was taken back, and the page that stood there still does. */
export function pageGoes(): () => void {
  const mine = begin();
  // the page that comes, or another one that is wanted, says so in the same moment: then it has the say
  return () => queueMicrotask(() => stand(mine));
}

/** The page is there; its parts are for so many seconds on their way, from the moment `start` is settled. */
export function pageComes(seconds: number, start?: Promise<unknown>): void {
  const mine = begin();
  if (!seconds) return stand(mine);
  const go = () => {
    if (mine === change) timer = setTimeout(() => stand(mine), seconds * 1000);
  };
  if (start) void start.then(go, go);
  else go();
}

export function afterStanding(run: Run): () => void {
  if (!moving && !waiting.size) {
    run();
    return () => undefined;
  }
  const mine = { run };
  waiting.add(mine);
  return () => void waiting.delete(mine);
}

function next(): void {
  if (moving) return;
  const [one] = waiting;
  if (!one) return;
  waiting.delete(one);
  if (waiting.size && !called) {
    called = true;
    afterPicture(() => {
      called = false;
      next();
    });
  }
  one.run();
}

/** Longer than this no picture is waited for: a window nobody sees draws none. */
const NO_PICTURE_MS = 120;

/** After the next picture was drawn, and not in the frame that draws it. */
function afterPicture(run: Run): void {
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    clearTimeout(late);
    run();
  };
  const late = setTimeout(once, NO_PICTURE_MS);
  requestAnimationFrame(() => setTimeout(once));
}

/** For tests: a page stands there, and nothing waits. */
export function resetTurns(): void {
  clearTimeout(timer);
  change++;
  [moving, called] = [false, false];
  waiting.clear();
}
