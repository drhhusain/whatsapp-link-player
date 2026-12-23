// Adds the player window to the page. WhatsApp's page has a report-only policy that Chrome
// complains about whenever any frame is added, and it lists the complaint under the script that
// added it, so every video put an error on this extension's page in chrome://extensions. The
// name below makes this one line not count as the extension's. Keep nothing else in this file:
// its real errors would be hidden too.
globalThis.__wlp.insertNode = (parent, node) => parent.appendChild(node);
//# sourceURL=link-player-insert-node
