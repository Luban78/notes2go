package cz.luban.notes2go;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
public final class NotificationPolicy699DCWTest {
  private static void eq(Object a,Object b) {
    if(!a.equals(b)) throw new AssertionError(a+" != "+b);
  }
  public static void main(String[] args) {
    List<Integer> rows=new ArrayList<>();
    for(int i=1;i<=20;i++) {
      rows.add(i);
      List<Integer> v=LubaNoteNotificationPolicy699DCW.visible(rows,0);
      eq(v.size(),Math.min(9,i));
      eq(v.get(v.size()-1),i);
      eq(rows.size(),i);
    }
    rows.remove(Integer.valueOf(20));
    eq(LubaNoteNotificationPolicy699DCW.visible(rows,0),Arrays.asList(11,12,13,14,15,16,17,18,19));
    rows.remove(Integer.valueOf(1));
    eq(LubaNoteNotificationPolicy699DCW.visible(rows,0),Arrays.asList(11,12,13,14,15,16,17,18,19));
    eq(LubaNoteNotificationPolicy699DCW.visible(Arrays.asList(1,2),0),Arrays.asList(1,2));
    eq(LubaNoteNotificationPolicy699DCW.visible(Arrays.asList(1,2),8),Arrays.asList(2));
    eq(LubaNoteNotificationPolicy699DCW.capacity(0),9);
    eq(LubaNoteNotificationPolicy699DCW.capacity(1),8);
    eq(LubaNoteNotificationPolicy699DCW.capacity(2),7);
    for(int i=0;i<100;i++) {
      List<Integer> v=LubaNoteNotificationPolicy699DCW.visible(rows,0);
      eq(v,Arrays.asList(11,12,13,14,15,16,17,18,19));
    }
    List<Integer> migrated=LubaNoteNotificationPolicy699DCW.prependMissing(
      Arrays.asList(1,2,2,3,4,5,6),Arrays.asList(5,6,7,8,9,10,11,12));
    eq(migrated,Arrays.asList(1,2,3,4,5,6,7,8,9,10,11,12));
    eq(LubaNoteNotificationPolicy699DCW.prependMissing(migrated,migrated),migrated);
    for(int total=12;total>=0;total--) {
      List<Integer> v=LubaNoteNotificationPolicy699DCW.visible(migrated,0);
      eq(migrated.size(),total);
      eq(v.size(),Math.min(9,total));
      eq(LubaNoteNotificationPolicy699DCW.hiddenCount(total,v.size()),Math.max(0,total-9));
      if(total>0) {
        eq(v.get(v.size()-1),total);
        migrated.remove(Integer.valueOf(total));
      }
    }
    java.util.Map<Integer,String> groups=new java.util.LinkedHashMap<>();
    java.util.Map<Integer,Long> times=new java.util.HashMap<>();
    groups.put(1,"note-A");groups.put(2,"note-A");groups.put(3,"");
    groups.put(4,"note-B");groups.put(5,"note-B");groups.put(6,"");
    groups.put(7,"note-C");
    for(int id:groups.keySet()) times.put(id,(long)id*1000);
    eq(LubaNoteNotificationPolicy699DCW.superseded(groups,times,0),Arrays.asList(1,4));
    eq(LubaNoteNotificationPolicy699DCW.superseded(groups,times,1),Arrays.asList(2,4));
    groups.remove(1);groups.remove(4);
    eq(LubaNoteNotificationPolicy699DCW.superseded(groups,times,0),Arrays.asList());
    groups.remove(2);
    eq(LubaNoteNotificationPolicy699DCW.superseded(groups,times,0),Arrays.asList());
    java.util.Map<Integer,Long> current=new java.util.LinkedHashMap<>();
    current.put(1,1000L);current.put(2,2000L);current.put(3,3000L);
    java.util.Map<Integer,Long> selected=new java.util.LinkedHashMap<>();
    selected.put(1,1000L);selected.put(2,1000L);selected.put(4,4000L);
    eq(LubaNoteNotificationPolicy699DCW.selectedOccurrences(current,selected),Arrays.asList(1));
    current.remove(1);
    eq(LubaNoteNotificationPolicy699DCW.selectedOccurrences(current,selected),Arrays.asList());
    eq(current.size(),2);
    System.out.println("699DCW6 policy PASS (nine visible, overflow, refill, recurrence, exact selection)");
  }
}
