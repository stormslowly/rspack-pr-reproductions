#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/inotify.h>

/* Coordinate a real generator rename at the analysis/registration boundary. */
int inotify_add_watch(int fd, const char *path, uint32_t mask) {
    static atomic_int moved;
    const char *source = getenv("REPRO_GENERATED_DIR");
    const char *destination = getenv("REPRO_PARKED_DIR");
    if (source && destination && strcmp(path, source) == 0 && !atomic_exchange(&moved, 1)) {
        if (rename(source, destination) != 0) {
            perror("move fixture directory");
            abort();
        }
    }
    int (*add_watch)(int, const char *, uint32_t) = dlsym(RTLD_NEXT, "inotify_add_watch");
    if (!add_watch) abort();
    return add_watch(fd, path, mask);
}
