#pragma once
// Which of two firmware versions is newer. Plain C, also compiled on the host
// by tools/test_version_cmp.c.
//
// Current form: X.Y.Z or X.Y.Z-RCn (3.0.0-RC1 < 3.0.0-RC2 < 3.0.0 < 3.0.1).
// Up to 29/12/2026 the version was the release date, DD/MM/YYYY[.rev].
#include <stdbool.h>
#include <stdio.h>
#include <string.h>

// major, minor, patch, rc; a final release sorts after every RC of it.
static bool version_parse_number(const char *s, int v[4]) {
  int end = 0;
  if (sscanf(s, "%d.%d.%d%n", &v[0], &v[1], &v[2], &end) != 3)
    return false;
  if (v[0] < 0 || v[1] < 0 || v[2] < 0)
    return false;
  if (!s[end]) {
    v[3] = 0x7fffffff;
    return true;
  }
  int tail = 0;
  return sscanf(s + end, "-RC%d%n", &v[3], &tail) == 1 && v[3] > 0 &&
         !s[end + tail];
}

// year, month, day, revision
static bool version_parse_date(const char *s, int v[4]) {
  int dd = 0, mm = 0, yy = 0, rr = 0;
  char tail = 0;
  int n = sscanf(s, "%d/%d/%d.%d%c", &dd, &mm, &yy, &rr, &tail);
  if (n != 4) {
    rr = 0;
    n = sscanf(s, "%d/%d/%d%c", &dd, &mm, &yy, &tail);
    if (n != 3)
      return false;
  }
  if (yy < 2020 || mm < 1 || mm > 12 || dd < 1 || dd > 31 || rr < 0)
    return false;
  v[0] = yy, v[1] = mm, v[2] = dd, v[3] = rr;
  return true;
}

static bool version_is_newer(const char *remote, const char *current) {
  if (!remote || !remote[0] || !current)
    return false;
  int r[4], c[4];
  bool r_num = version_parse_number(remote, r);
  bool c_num = version_parse_number(current, c);
  if (r_num != c_num) {
    // A numbered release follows every dated one; never go back to a date.
    int other[4];
    if (c_num)
      return false;
    if (version_parse_date(current, other))
      return true;
    return strcmp(remote, current) != 0;
  }
  if (r_num || (version_parse_date(remote, r) && version_parse_date(current, c))) {
    for (int i = 0; i < 4; i++)
      if (r[i] != c[i])
        return r[i] > c[i];
    return false;
  }
  return strcmp(remote, current) != 0;
}
