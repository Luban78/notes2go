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
      List<Integer> v=LubaNoteNotificationPolicy699DCW.visible(rows,1);
      eq(v.size(),Math.min(7,i));
      eq(v.get(v.size()-1),i);
      eq(rows.size(),i);
    }
    rows.remove(Integer.valueOf(20));
    eq(LubaNoteNotificationPolicy699DCW.visible(rows,1),Arrays.asList(13,14,15,16,17,18,19));
    rows.remove(Integer.valueOf(1));
    eq(LubaNoteNotificationPolicy699DCW.visible(rows,1),Arrays.asList(13,14,15,16,17,18,19));
    eq(LubaNoteNotificationPolicy699DCW.visible(Arrays.asList(1,2),0),Arrays.asList(1,2));
    eq(LubaNoteNotificationPolicy699DCW.visible(Arrays.asList(1,2),8),Arrays.asList(2));
    for(int i=0;i<100;i++) {
      List<Integer> v=LubaNoteNotificationPolicy699DCW.visible(rows,0);
      eq(v,Arrays.asList(13,14,15,16,17,18,19));
    }
    List<Integer> migrated=LubaNoteNotificationPolicy699DCW.prependMissing(
      Arrays.asList(1,2,2,3,4,5,6),Arrays.asList(5,6,7,8,9,10,11,12));
    eq(migrated,Arrays.asList(1,2,3,4,5,6,7,8,9,10,11,12));
    eq(LubaNoteNotificationPolicy699DCW.prependMissing(migrated,migrated),migrated);
    for(int total=12;total>=0;total--) {
      List<Integer> v=LubaNoteNotificationPolicy699DCW.visible(migrated,1);
      eq(migrated.size(),total);
      eq(v.size(),Math.min(7,total));
      eq(LubaNoteNotificationPolicy699DCW.hiddenCount(total,v.size()),Math.max(0,total-7));
      if(total>0) {
        eq(v.get(v.size()-1),total);
        migrated.remove(Integer.valueOf(total));
      }
    }
    System.out.println("699DCW2 policy PASS (migration, deduplication, 12-to-0 refill, selection, preservation, reserve)");
  }
}
