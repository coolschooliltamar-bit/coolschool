import il.aluma.app.WaUnderstand;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;

/** Reads lessons (L) and cases (C) as tab-separated lines; prints what the Java rules understood – one line per case. */
public class WaUnderstandCheck {
    public static void main(String[] a) throws Exception {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        List<WaUnderstand.Lesson> lessons = new ArrayList<>(); String line;
        StringBuilder out = new StringBuilder();
        while ((line = in.readLine()) != null) {
            String[] f = line.split("\t", -1);
            if (f[0].equals("L")) lessons.add(new WaUnderstand.Lesson(f[1], f[2], f[3].isEmpty() ? null : Integer.valueOf(f[3]), f[4], f[5]));
            else if (f[0].equals("C")) {
                String[] d = f[1].split("[-T:]"); Calendar now = Calendar.getInstance();
                now.set(Integer.parseInt(d[0]), Integer.parseInt(d[1]) - 1, Integer.parseInt(d[2]), Integer.parseInt(d[3]), Integer.parseInt(d[4]), 0);
                WaUnderstand.Result r = WaUnderstand.understand(f[2], lessons, now, f.length > 3 ? f[3] : "");
                out.append(r == null ? "null" : r.kind + "\t" + r.subject + "\t" + r.day + "\t" + r.relevant + "\t" + r.lesson + "\t" + r.summary).append('\n');
            }
            else if (f[0].equals("H")) {
                WaUnderstand.Homework h = WaUnderstand.homework(f[1], lessons, f.length > 2 ? f[2] : "");
                out.append(h == null ? "null" : h.subject + "\t" + h.due + "\t" + h.pages + "\t" + h.exercises + "\t" + h.score).append('\n');
            }
        }
        System.out.write(out.toString().getBytes(StandardCharsets.UTF_8)); System.out.flush();
    }
}
