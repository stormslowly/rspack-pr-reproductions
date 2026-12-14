#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/inotify.h>
#include <sys/stat.h>
#include <unistd.h>

int inotify_add_watch(int fd, const char *path, uint32_t mask) {
  int (*add_watch)(int, const char *, uint32_t) =
      dlsym(RTLD_NEXT, "inotify_add_watch");
  const char *project = getenv("CASE_PROJECT");
  const char *intermediate = getenv("CASE_INTERMEDIATE");
  static int created = 0;
  if (!created && project && intermediate && strcmp(path, project) == 0) {
    if (mkdir(intermediate, 0700) != 0) _exit(81);
    created = 1;
  }
  return add_watch(fd, path, mask);
}
