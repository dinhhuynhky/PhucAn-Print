// cc -Isrc tools/test_version_cmp.c -o /tmp/t && /tmp/t
#include "version_cmp.h"

int main(void) {
  static const struct { const char *remote, *current; bool newer; } t[] = {
      {"3.0.0-RC1", "28/12/2026", true},     {"3.0.0-RC1", "25/12/2026.2", true},
      {"29/12/2026", "3.0.0-RC1", false},    {"31/12/2030", "3.0.0-RC1", false},
      {"3.0.0-RC1", "3.0.0-RC1", false},     {"3.0.0-RC2", "3.0.0-RC1", true},
      {"3.0.0-RC10", "3.0.0-RC9", true},     {"3.0.0", "3.0.0-RC9", true},
      {"3.0.0-RC9", "3.0.0", false},         {"3.0.1-RC1", "3.0.0", true},
      {"3.10.0", "3.9.9", true},             {"2.9.9", "3.0.0-RC1", false},
      {"29/12/2026", "28/12/2026", true},    {"25/12/2026.2", "25/12/2026", true},
      {"25/12/2026.2", "28/12/2026", false}, {"01/01/2027", "31/12/2026", true},
      {"3.0.0-RC", "3.0.0-RC1", false},      {"3.0.0-RC2x", "3.0.0-RC1", false},
      {"", "3.0.0", false},
  };
  int bad = 0;
  for (size_t i = 0; i < sizeof(t) / sizeof(t[0]); i++)
    if (version_is_newer(t[i].remote, t[i].current) != t[i].newer) {
      printf("FAIL %s > %s\n", t[i].remote, t[i].current);
      bad++;
    }
  printf("version_cmp: %zu cases, %d failed\n", sizeof(t) / sizeof(t[0]), bad);
  return bad != 0;
}
