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
    System.out.println("699DCW policy PASS (selection, promotion, preservation, repeated reads, reserve)");
  }
}
