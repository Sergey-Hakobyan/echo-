#import <Cocoa/Cocoa.h>
#import <ApplicationServices/ApplicationServices.h>
#include <node_api.h>

static id attr(id item, NSString *key) {
    CFTypeRef value = NULL;
    if (!item || AXUIElementCopyAttributeValue((__bridge AXUIElementRef)item, (__bridge CFStringRef)key, &value)) return nil;
    return CFBridgingRelease(value);
}
static NSString *str(id item, NSString *key) {
    id value = attr(item, key);
    return [value isKindOfClass:NSString.class] ? value : @"";
}
static BOOL set(id item, NSString *key, id value) {
    return !AXUIElementSetAttributeValue((__bridge AXUIElementRef)item, (__bridge CFStringRef)key, (__bridge CFTypeRef)value);
}
static CGRect rect(id item) {
    CGRect frame = CGRectZero;
    id p = attr(item, @"AXPosition"), s = attr(item, @"AXSize");
    if (p) AXValueGetValue((__bridge AXValueRef)p, kAXValueCGPointType, &frame.origin);
    if (s) AXValueGetValue((__bridge AXValueRef)s, kAXValueCGSizeType, &frame.size);
    return frame;
}
static void key(pid_t pid, CGKeyCode code, BOOL command) {
    for (int down=1; down>=0; --down) {
        CGEventRef event = CGEventCreateKeyboardEvent(NULL, code, down);
        CGEventSetFlags(event, command ? kCGEventFlagMaskCommand : 0);
        CGEventPostToPid(pid,event);
        CFRelease(event);
    }
}
// Typing triggers Telegram's search delegate; setting AXValue alone need not.
static BOOL typeSearch(pid_t pid, id target, id field, NSString *name) {
    if (!name.length || name.length > 120 || [name rangeOfCharacterFromSet:NSCharacterSet.controlCharacterSet].location != NSNotFound) return NO;
    set(field, @"AXFocused", @YES);
    if (![attr(target, @"AXFocusedUIElement") isEqual:field]) return NO;
    key(pid, 0, YES);
    UniChar chars[120];
    [name getCharacters:chars range:NSMakeRange(0,name.length)];
    for (int down=1; down>=0; down--) {
        CGEventRef ev = CGEventCreateKeyboardEvent(NULL, 0, down);
        CGEventSetFlags(ev, 0);
        CGEventKeyboardSetUnicodeString(ev, name.length, chars);
        CGEventPostToPid(pid, ev);
        CFRelease(ev);
    }
    return YES;
}
static BOOL clickSearch(pid_t pid, id field, CGRect bounds) {
    CGRect r=rect(field);
    if (CGRectIsEmpty(r) || !CGRectIntersectsRect(r,bounds)) return NO;
    CGPoint point=CGPointMake(CGRectGetMidX(r),CGRectGetMidY(r));
    if (NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier != pid) return NO;
    CGEventRef move=CGEventCreateMouseEvent(NULL,kCGEventMouseMoved,point,kCGMouseButtonLeft);
    CGEventPost(kCGHIDEventTap,move);
    CFRelease(move);
    for (int down=1; down>=0; down--) {
        CGEventRef event=CGEventCreateMouseEvent(NULL,down?kCGEventLeftMouseDown:kCGEventLeftMouseUp,point,kCGMouseButtonLeft);
        CGEventSetIntegerValueField(event,kCGMouseEventClickState,1);
        CGEventPost(kCGHIDEventTap,event);
        CFRelease(event);
    }
    return YES;
}

static NSArray *visible(id win, CGRect bounds) {
    NSMutableArray *queue = [NSMutableArray arrayWithObject:win];
    for (NSUInteger i=0; i<queue.count && i<700; i++) {
        id entry = queue[i];
        NSString *role = str(entry, @"AXRole");
        if ([role isEqual:@"AXStaticText"] || [role isEqual:@"AXTextArea"]) continue;
        NSArray *children = attr(entry, @"AXVisibleChildren") ?: attr(entry, @"AXChildren");
        if (![children isKindOfClass:NSArray.class]) continue;
        for (id child in children) {
            if (queue.count>=700) break;
            CGRect r=rect(child);
            if (CGRectIsEmpty(r) || CGRectIntersectsRect(bounds,r)) [queue addObject:child];
        }
    }
    return queue;
}
static BOOL matches(id item, NSString *name) {
    if (!name.length) return NO;
    for (NSString *k in @[@"AXTitle",@"AXDescription",@"AXValue"]) {
        NSString *v = [str(item,k) stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
        if ([v caseInsensitiveCompare:name]==NSOrderedSame) return YES;
    }
    return NO;
}
static BOOL press(id item) {
    for (int i=0; i<4 && item; i++,item=attr(item,@"AXParent")) {
        if (AXUIElementPerformAction((__bridge AXUIElementRef)item, kAXPressAction)==kAXErrorSuccess) return YES;
        if ([str(item,@"AXRole") isEqual:@"AXRow"] && set(item, @"AXSelected", @YES)) return YES;
    }
    return NO;
}
static BOOL exactLabel(id item, NSString *name) {
    NSString *title = str(item, @"AXDescription");
    if (!title.length) title = str(item, @"AXTitle");
    return [[title componentsSeparatedByString:@"\n"].firstObject caseInsensitiveCompare:name] == NSOrderedSame;
}

// Telegram exposes the normal chat list and matching messages alongside the
// search overlay. Only the first section of the results list contains contacts.
static NSString *selectTelegram(NSArray *items, NSString *name, id field, pid_t pid) {
    if ([attr(field,@"AXFocused") boolValue] &&
        ![str(field,@"AXDescription") containsString:@"⌘"] && items.count < 90) {
        id exact = nil;
        BOOL hasSections = NO;
        for (id button in items) {
            NSString *role = str(button,@"AXRole");
            if ([role isEqual:@"AXStaticText"] && (matches(button,@"КОНТАКТЫ И ЧАТЫ") || matches(button,@"CONTACTS AND CHATS"))) hasSections = YES;
            if (![role isEqual:@"AXButton"] || !matches(button,name)) continue;
            if (exact) return @"ambiguous";
            exact = button;
        }
        if (!hasSections && exact) {
            if ([attr(exact,@"AXSelected") boolValue] &&
                NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier == pid) {
                key(pid,36,NO);
                return @"ok";
            }
            return press(exact) ? @"ok" : @"failed";
        }
    }
    for (id list in items) {
        if (![str(list,@"AXRole") isEqual:@"AXList"]) continue;
        BOOL contacts = NO;
        BOOL sectioned = NO;
        id candidate = nil;
        for (id child in attr(list,@"AXChildren")) {
            NSString *role = str(child,@"AXRole");
            if ([role isEqual:@"AXStaticText"]) {
                sectioned = YES;
                if (contacts) break;
                NSString *label = [NSString stringWithFormat:@"%@ %@ %@", str(child,@"AXValue"),str(child,@"AXDescription"),str(child,@"AXTitle")];
                contacts = [label localizedCaseInsensitiveContainsString:@"КОНТАКТЫ И ЧАТЫ"] ||
                           [label localizedCaseInsensitiveContainsString:@"CONTACTS AND CHATS"] ||
                           [label localizedCaseInsensitiveContainsString:@"CHATS AND CONTACTS"];
            } else if (contacts && [role isEqual:@"AXButton"] && exactLabel(child,name)) {
                if (candidate) return @"ambiguous";
                candidate = child;
            }
        }
        if (candidate) return press(candidate) ? @"ok" : @"failed";
        // In the compact switcher the exact result is a selected button with
        // its name in AXTitle. Never use a chat preview or a message as a name.
        if (!sectioned && items.count < 80) {
            for (id child in attr(list,@"AXChildren")) {
                if (![str(child,@"AXRole") isEqual:@"AXButton"] ||
                    [str(child,@"AXTitle") caseInsensitiveCompare:name] != NSOrderedSame) continue;
                if (candidate) return @"ambiguous";
                candidate=child;
            }
            if (candidate && [attr(candidate,@"AXSelected") boolValue])
                return press(candidate) ? @"ok" : @"failed";
        }
    }
    return @"notfound";
}

static NSString *perform(NSDictionary *request) {
    NSString *site=request[@"site"], *op=request[@"op"], *name=request[@"name"], *body=request[@"body"];
    NSString *bundle=@{@"telegram":@"ru.keepcoder.Telegram",@"whatsapp":@"net.whatsapp.WhatsApp",@"spotify":@"com.spotify.client"}[site];
    if (!bundle) return @"missing";
    NSRunningApplication *app=[NSRunningApplication runningApplicationsWithBundleIdentifier:bundle].firstObject;
    if (!app) return @"missing";
    if ([op isEqual:@"close"]) return [app terminate] ? @"closing" : @"failed";
    if ([op isEqual:@"active"]) return app.active ? @"active" : @"background";
    if ([op isEqual:@"activate"]) return [app activateWithOptions:0] ? @"ok":@"failed";
    if (!app.active && ![op isEqual:@"search"] && ![op isEqual:@"select"] && ![op isEqual:@"verify"]) return @"inactive";
    if (!AXIsProcessTrusted()) return @"permission";
    pid_t pid = app.processIdentifier;
    id target=CFBridgingRelease(AXUIElementCreateApplication(pid));
    AXUIElementSetMessagingTimeout((__bridge AXUIElementRef)target,0.4);
    if (!app.active && ![attr(target,@"AXFrontmost") boolValue]) {
        if (![op isEqual:@"search"] || !set(target,@"AXFrontmost",@YES)) return @"inactive";
        return @"retry";
    }
    id win=attr(target,@"AXFocusedWindow") ?: attr(target,@"AXMainWindow");
    if (!win) return @"inactive";
    CGRect bounds=rect(win);
    NSArray *items=visible(win,bounds);
    id search=nil, editor=nil, row=nil, heading=nil;
    BOOL telegram = [site isEqual:@"telegram"];
    id focused = attr(target,@"AXFocusedUIElement");
    BOOL ambiguous = NO;
    CGFloat split=MIN(430, bounds.size.width*0.48);
    for (id item in items) {
        NSString *role=str(item,@"AXRole");
        CGRect r=rect(item);
        CGFloat x=r.origin.x-bounds.origin.x,y=r.origin.y-bounds.origin.y;
        if (CGRectIsEmpty(r)) continue;
        if ([role isEqual:@"AXTextField"] || [role isEqual:@"AXTextArea"] || [role isEqual:@"AXComboBox"]) {
            NSString *label=[NSString stringWithFormat:@"%@ %@ %@",str(item,@"AXSubrole"),str(item,@"AXPlaceholderValue"),str(item,@"AXDescription")];
            if ((y<180 || (telegram && [focused isEqual:item] && [str(item,@"AXSubrole") isEqual:@"AXSearchField"])) && (x<split || [focused isEqual:item]) &&
                ([label localizedCaseInsensitiveContainsString:@"search"] || [label localizedCaseInsensitiveContainsString:@"поиск"] || [attr(item,@"AXFocused") boolValue])) search=item;
            else if (y>bounds.size.height*0.60 && x>120) editor=item;
            continue;
        }
        if ([op isEqual:@"search"] || [op isEqual:@"quick"]) continue;
        if (telegram) {
            if ([role isEqual:@"AXButton"] && y<110 && x>170 && exactLabel(item,name) &&
                ![str(attr(item,@"AXParent"),@"AXRole") isEqual:@"AXList"]) heading=item;
            continue;
        }
        if (!matches(item,name)) continue;
        if (y<110 && x>170 && x>=MIN(255,split-30)) heading=item;
        else if (y>40 && x<split) {
            if (row && fabs(rect(row).origin.y-r.origin.y)>16) ambiguous = YES;
            row=item;
        }
    }
    if ([op isEqual:@"search"] || [op isEqual:@"quick"]) {
        if (telegram && [op isEqual:@"quick"] && ![attr(search,@"AXFocused") boolValue]) {
            key(pid,40,YES);
            return @"retry";
        }
        if (telegram && search && ![attr(search,@"AXFocused") boolValue]) {
            if (!clickSearch(pid,search,bounds)) return @"failed";
            return @"retry";
        }
        if (!search) {
            key(pid,[site isEqual:@"telegram"] ? 40 : 3,YES);
            return @"retry";
        }
        if (typeSearch(pid,target,search,name)) return @"ok";
        return set(search,@"AXValue",name) ? @"ok":@"failed";
    }
    if ([op isEqual:@"select"]) {
        if (telegram) {
            if (!search || ![str(search,@"AXValue").lowercaseString isEqual:name.lowercaseString]) return @"notfound";
            return selectTelegram(items,name,search,pid);
        }
        if (ambiguous) return @"ambiguous";
        if (!search || ![str(search,@"AXValue").lowercaseString isEqual:name.lowercaseString] || !row) return @"notfound";
        return press(row) ? @"ok":@"failed";
    }
    if (!heading || !editor || search && [attr(search,@"AXFocused") boolValue]) return @"unverified";
    if ([op isEqual:@"verify"]) return @"ok";
    if ([op isEqual:@"draft"]) {
        id value=attr(editor,@"AXValue");
        if (![value isKindOfClass:NSString.class] || [value length]) return @"draft";
        if (!body.length || !set(editor,@"AXFocused",@YES)) return @"failed";
        return set(editor,@"AXValue",body) ? @"ok":@"failed";
    }
    if ([op isEqual:@"send"] && app.active && [attr(editor,@"AXFocused") boolValue] &&
        body.length && [str(editor,@"AXValue") isEqual:body]) {
        key(pid,36,NO);
        return @"ok";
    }
    if ([op isEqual:@"check"] && [attr(editor,@"AXValue") isEqual:@""]) return @"ok";
    return @"failed";
}
static napi_value call(napi_env env, napi_callback_info info) {
    @autoreleasepool {
        size_t n=1, length=0;
        napi_value arg, result;
        char buffer[16384];
        napi_get_cb_info(env,info,&n,&arg,NULL,NULL);
        if (!n || napi_get_value_string_utf8(env,arg,buffer,sizeof(buffer),&length)!=napi_ok) return NULL;
        NSDictionary *req=[NSJSONSerialization JSONObjectWithData:[NSData dataWithBytes:buffer length:length] options:0 error:nil];
        NSString *value=@"failed";
        @try { if ([req isKindOfClass:NSDictionary.class]) value=perform(req); }
        @catch (NSException *ex) { value=@"failed"; }
        napi_create_string_utf8(env,value.UTF8String,NAPI_AUTO_LENGTH,&result);
        return result;
    }
}
NAPI_MODULE_INIT() {
    napi_value fn;
    napi_create_function(env,"chat",NAPI_AUTO_LENGTH,call,NULL,&fn);
    return fn;
}
