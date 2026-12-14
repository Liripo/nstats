#import <AppKit/AppKit.h>
#import <CoreServices/CoreServices.h>
#include <stdatomic.h>
#include <stdbool.h>

static atomic_bool loginLaunch;

// NSH registers native modules before NSApplication.run. Capture the Apple
// event during didFinishLaunching, before the JS thread asks about it.
void nstats_observe_launch(void) {
    @autoreleasepool {
        [[NSNotificationCenter defaultCenter]
            addObserverForName:NSApplicationDidFinishLaunchingNotification
            object:nil queue:nil usingBlock:^(NSNotification *notification) {
                NSAppleEventDescriptor *event = NSAppleEventManager.sharedAppleEventManager.currentAppleEvent;
                atomic_store(&loginLaunch, event.eventID == kAEOpenApplication &&
                    [event paramDescriptorForKeyword:keyAEPropData].enumCodeValue == keyAELaunchedAsLogInItem);
            }];
    }
}

bool nstats_login_launch(void) {
    return atomic_load(&loginLaunch);
}
