package com.worldeditor.structureworld;

import android.app.Activity;
import android.app.Dialog;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.InputFilter;
import android.text.InputType;
import android.view.Gravity;
import android.view.Window;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.function.Consumer;

/** App-themed input; only the resulting group leaves this dialog. */
final class AgeEntryDialog {
    static Dialog show(Activity activity, Consumer<AdAgeGroup> chosen, Runnable dismissed) {
        Dialog dialog = new Dialog(activity);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        float density = activity.getResources().getDisplayMetrics().density;
        int pad = Math.round(20 * density);
        Typeface body = font(activity, "PixelifySans.ttf");
        LinearLayout panel = new LinearLayout(activity);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(pad, pad, pad, pad);
        panel.setBackground(box(Color.rgb(43, 44, 47), Color.rgb(100, 103, 109), density));
        TextView title = new TextView(activity);
        title.setText("Your age"); title.setTextSize(24); title.setTextColor(Color.WHITE);
        title.setTypeface(font(activity, "Silkscreen-Bold.ttf"));
        panel.addView(title);
        TextView hint = new TextView(activity);
        hint.setText("StructureWorld is for ages 13 and above. Enter your age in years; only your age group is saved.");
        hint.setTextSize(14); hint.setTextColor(Color.LTGRAY); hint.setTypeface(body);
        hint.setPadding(0, pad / 2, 0, pad);
        panel.addView(hint);
        EditText input = new EditText(activity);
        input.setHint("Age"); input.setTextColor(Color.WHITE); input.setHintTextColor(Color.GRAY);
        input.setTextSize(20); input.setTypeface(body); input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_NUMBER);
        input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(3)});
        input.setPadding(pad / 2, pad / 2, pad / 2, pad / 2);
        input.setBackground(box(Color.rgb(20, 20, 22), Color.rgb(120, 122, 126), density));
        panel.addView(input, new LinearLayout.LayoutParams(-1, Math.round(54 * density)));
        Button proceed = button(activity, "Continue", body, 0xff3c8527, density);
        LinearLayout.LayoutParams action = new LinearLayout.LayoutParams(-1, Math.round(52 * density));
        action.topMargin = pad;
        panel.addView(proceed, action);
        Button later = button(activity, "Later", body, 0xff44464b, density);
        LinearLayout.LayoutParams secondary = new LinearLayout.LayoutParams(-1, Math.round(48 * density));
        secondary.topMargin = pad / 2;
        panel.addView(later, secondary);
        proceed.setOnClickListener(view -> {
            try {
                AdAgeGroup group = AdAgeGroup.fromAge(input.getText().toString());
                dialog.dismiss(); chosen.accept(group);
            } catch (IllegalArgumentException error) {
                input.setError("Enter a whole age from 0 to 120.");
                input.requestFocus();
            }
        });
        later.setOnClickListener(view -> { dialog.dismiss(); chosen.accept(AdAgeGroup.OFF); });
        dialog.setOnCancelListener(value -> chosen.accept(AdAgeGroup.OFF));
        dialog.setOnDismissListener(value -> dismissed.run());
        dialog.setCanceledOnTouchOutside(false);
        ScrollView scroll = new ScrollView(activity);
        scroll.setFillViewport(false); scroll.addView(panel);
        dialog.setContentView(scroll);
        Window window = dialog.getWindow();
        window.setBackgroundDrawableResource(android.R.color.transparent);
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        dialog.show();
        window.setLayout(Math.min(activity.getResources().getDisplayMetrics().widthPixels - pad,
            Math.round(380 * density)), WindowManager.LayoutParams.WRAP_CONTENT);
        window.setGravity(Gravity.CENTER);
        return dialog;
    }

    private static Typeface font(Activity activity, String name) {
        try { return Typeface.createFromAsset(activity.getAssets(), "www/fonts/" + name); }
        catch (RuntimeException error) { return Typeface.DEFAULT; }
    }

    private static GradientDrawable box(int color, int border, float density) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color); drawable.setStroke(Math.round(2 * density), border);
        return drawable;
    }

    private static Button button(Activity activity, String text, Typeface font, int color, float density) {
        Button button = new Button(activity);
        button.setText(text); button.setAllCaps(false); button.setTextSize(17);
        button.setTypeface(font); button.setTextColor(Color.WHITE);
        button.setBackground(box(color, 0xff141517, density));
        return button;
    }
}
