package cz.luban.notes2go;

import java.util.ArrayList;
import java.util.List;

/** Oldest-first input, newest reminders visible. No Android or alarm dependency. */
final class LubaNoteNotificationPolicy699DCW {
  private LubaNoteNotificationPolicy699DCW() {}
  static int capacity(int otherNotifications) {
    // At most 7 individual alerts + one summary, with room for OEM grouping.
    // Always retain a slot for a new alert even if unrelated notifications fill the shade.
    return Math.max(1, Math.min(7, 8 - Math.max(0, otherNotifications)));
  }
  // Previously hidden legacy deliveries precede the already tracked queue.
  // Never duplicate an ID, and preserve the established order of tracked rows.
  static List<Integer> prependMissing(List<Integer> recoveredOldestFirst, List<Integer> tracked) {
    java.util.LinkedHashSet<Integer> merged=new java.util.LinkedHashSet<>();
    java.util.HashSet<Integer> existing=new java.util.HashSet<>(tracked);
    for(int id:recoveredOldestFirst) if(!existing.contains(id)) merged.add(id);
    merged.addAll(tracked);
    return new ArrayList<>(merged);
  }
  static int hiddenCount(int total,int visible) {
    return Math.max(0,total-visible);
  }
  static List<Integer> visible(List<Integer> oldestFirst, int otherNotifications) {
    int from = Math.max(0, oldestFirst.size() - capacity(otherNotifications));
    return new ArrayList<>(oldestFirst.subList(from, oldestFirst.size()));
  }
}
