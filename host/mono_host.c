// SPDX-License-Identifier: GPL-3.0-or-later
#include "../components/printers/mono_raster.h"
#include <assert.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
static unsigned random_state=123456789;
static unsigned rnd(void) { random_state=1664525u*random_state+1013904223u;return random_state; }
int main(void) {
 uint8_t src[5200*3],got[700],expected[700];
 const unsigned char m[4][4]={{0,8,2,10},{12,4,14,6},{3,11,1,9},{15,7,13,5}};
 for(int c=0;c<4096;c++) {
  int w=1+rnd()%5100,sw=1+rnd()%5100,bpp=(c&1)?3:1,scale=(c&2)?2:1,left=rnd()%129,y=c&3;
  for(int i=0;i<sw*bpp;i++)src[i]=(c%7==0)?255:(c%7==1)?0:(rnd()>>24);
  memset(got,0,sizeof(got));memset(expected,0,sizeof(expected));
  unsigned ink=0;
  for(int x=0;x<w&&(x+left)/scale<sw;x++) {
   const uint8_t *p=src+((x+left)/scale)*bpp;
   unsigned g=bpp==1?p[0]:(77u*p[0]+150u*p[1]+29u*p[2])>>8;
   if(g<m[y][x&3]*16+8){expected[x/8]|=0x80>>(x&7);ink++;}
  }
  assert(mono_pack(got,w,src,sw,bpp,left,scale==2,y)==ink);
  assert(!memcmp(got,expected,sizeof(got)));
 }
// 300 dpi input for two output rows: every grey as dark as it should be
 for(int g=0;g<256;g++) {
  unsigned ink=0;
  memset(src,g,sizeof(src));
  for(int y=0;y<4;y++)ink+=mono_pack_double(got,4736,src,2480,1,118,y);
  int want=(255-g)*100/255,is=(int)(ink*100/(4*4736));
  assert(is-want<=4&&want-is<=4);
  assert(g!=0||is==100);assert(g!=255||is==0);
 }
 // edges stay where the source has them, also with an odd left margin
 for(int left=117;left<120;left++) {
  memset(src,255,sizeof(src));memset(src+100,0,50);memset(got,0,sizeof(got));
  assert(mono_pack_double(got,4736,src,2480,1,left,1)==100);
  for(int x=0;x<4736;x++)assert(!!(got[x/8]&(0x80>>(x&7)))==((x+left)/2>=100&&(x+left)/2<150));
 }
 puts("Mono raster: 4096 byte-exact gray/RGB cases, 300/600 dpi, all dither phases, clipping and partial bytes passed");
}
