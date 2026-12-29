// Background timer for hosted matches when the tab is hidden.
let timer = null;

self.onmessage = (ev) => {
    if (ev.data === 'start') {
        if (timer) return;
        timer = setInterval(() => self.postMessage('tick'), 33);
        return;
    }
    if (ev.data === 'stop' && timer) {
        clearInterval(timer);
        timer = null;
    }
};
