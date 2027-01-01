// really waits: "wait until 'nothing' is seen, or so long" came back after a second or two
var from = new Date().getTime();
while (new Date().getTime() - from < Number(MS)) {}
