// Activation codes (components/activation) against openssl's signatures:
//   activation_host <pubkey hex> <id> <code>   prints ok or no
#include "activation_code.h"
#include <stdio.h>
int main(int argc, char **argv)
{
    char clean[ACTIVATION_CODE_MAX];
    if (argc != 4)
        return 2;
    puts(activation_code_ok(argv[2], argv[3], argv[1], clean) ? "ok" : "no");
    return 0;
}
