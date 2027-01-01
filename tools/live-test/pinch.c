/* Two fingers closing on the pretend Android phone's screen, as quick as a person's: pinch <device> <max x> <max y> [milliseconds]
   [x1 y1 x2 y2]: where each finger lands, in parts of the screen; they close to a fifth of that. Without them, across the big map.
   Writes the touchscreen's own events, all the numbers of a step at once. Built on the computer that runs the test (pinch.sh). */
#include <fcntl.h>
#include <linux/input.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
static struct input_event b[32]; static int n, fd;
static void e(int t, int c, int v) { memset(&b[n], 0, sizeof b[n]); b[n].type = t; b[n].code = c; b[n].value = v; n++; }
static int send(void) { e(EV_SYN, SYN_REPORT, 0); int ok = write(fd, b, n * sizeof b[0]) == (ssize_t)(n * sizeof b[0]); n = 0; return ok; }
int main(int c, char **a) {
  if (c < 4 || (fd = open(a[1], O_WRONLY)) < 0) return 1;
  double X = atof(a[2]), Y = atof(a[3]); int ms = c > 4 ? atoi(a[4]) : 300, own = c > 8, steps = ms / 12, ok = 1;
  double at[4]; for (int i = 0; i < 4; i++) at[i] = own ? atof(a[5 + i]) : 0;
  struct timespec t = {0, 12 * 1000000L};
  for (int i = 0; i <= steps; i++) {
    double k = (double)i / steps, half = .40 - .35 * k, y = .36 - .02 * k;
    for (int f = 0; f < 2; f++) {
      int s = f ? 1 : -1;
      double px = .5 + s * half, py = y + s * half * .1;
      if (own) { double q = 1 - .8 * k, mx = (at[0] + at[2]) / 2, my = (at[1] + at[3]) / 2; px = mx + (at[f * 2] - mx) * q; py = my + (at[f * 2 + 1] - my) * q; }
      e(EV_ABS, ABS_MT_SLOT, f); if (!i) e(EV_ABS, ABS_MT_TRACKING_ID, 700 + f);
      e(EV_ABS, ABS_MT_POSITION_X, (int)(X * px)); e(EV_ABS, ABS_MT_POSITION_Y, (int)(Y * py)); e(EV_ABS, ABS_MT_PRESSURE, 50);
    }
    if (!i) e(EV_KEY, BTN_TOUCH, 1);
    ok &= send(); nanosleep(&t, 0);
  }
  for (int f = 0; f < 2; f++) { e(EV_ABS, ABS_MT_SLOT, f); e(EV_ABS, ABS_MT_TRACKING_ID, -1); }
  e(EV_KEY, BTN_TOUCH, 0); ok &= send();
  return ok ? 0 : 2;
}
