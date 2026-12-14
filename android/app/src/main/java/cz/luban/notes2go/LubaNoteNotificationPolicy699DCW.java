package cz.luban.notes2go;

import java.util.ArrayList;
import java.util.List;

/** Oldest-first input, newest reminders visible. No Android or alarm dependency. */
final class LubaNoteNotificationPolicy699DCW {
  private LubaNoteNotificationPolicy699DCW() {}
  static int capacity(int otherNotifications) {
    // Nine children plus one explicit group parent fit the observed ten-slot budget.
    // Reserve room for other active app notifications; keep a slot for a fresh alert.
    return Math.max(1, Math.min(9, 9 - Math.max(0, otherNotifications)));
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
  // Only entries with a verified recurring-note identity can be superseded.
  // A freshly delivered alert wins so its first notification is never suppressed.
  static List<Integer> superseded(java.util.Map<Integer,String> groups,
      java.util.Map<Integer,Long> times,int fresh) {
    java.util.Map<String,Integer> keep=new java.util.HashMap<>();
    for(java.util.Map.Entry<Integer,String> entry:groups.entrySet()) {
      int id=entry.getKey();
      String group=entry.getValue();
      if(group==null || group.isEmpty()) continue;
      Integer previous=keep.get(group);
      if(previous==null || id==fresh || (previous!=fresh &&
          times.get(id)>times.get(previous))) keep.put(group,id);
    }
    List<Integer> out=new ArrayList<>();
    for(java.util.Map.Entry<Integer,String> entry:groups.entrySet())
      if(entry.getValue()!=null && !entry.getValue().isEmpty() &&
          !entry.getKey().equals(keep.get(entry.getValue()))) out.add(entry.getKey());
    return out;
  }
  // Match a selected delivered occurrence, never an ID reused at a new time.
  static List<Integer> selectedOccurrences(java.util.Map<Integer,Long> current,
      java.util.Map<Integer,Long> selected) {
    List<Integer> out=new ArrayList<>();
    for(java.util.Map.Entry<Integer,Long> e:selected.entrySet())
      if(e.getKey()>0 && e.getValue()!=null && e.getValue().equals(current.get(e.getKey())))
        out.add(e.getKey());
    return out;
  }
  static int hiddenCount(int total,int visible) {
    return Math.max(0,total-visible);
  }
  static List<Integer> visible(List<Integer> oldestFirst, int otherNotifications) {
    int from = Math.max(0, oldestFirst.size() - capacity(otherNotifications));
    return new ArrayList<>(oldestFirst.subList(from, oldestFirst.size()));
  }
}
