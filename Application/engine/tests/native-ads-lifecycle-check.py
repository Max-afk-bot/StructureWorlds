"""Exercise app-owned Android controllers with deterministic platform/SDK callbacks.

No real SDK delivery is claimed. Stubs compile only in a temporary test directory.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess

application = Path(__file__).resolve().parents[2]
native = application / 'android/src/com/worldeditor/structureworld'
jdk = Path((application / 'build-tools/jdk-17-path.txt').read_text().strip())

stubs = {
    'android/content/SharedPreferences': '''package android.content;
public interface SharedPreferences {
 String getString(String key,String fallback); Editor edit();
 interface Editor { Editor putString(String key,String value); Editor remove(String key); void apply(); }
}''',
    'android/content/Context': '''package android.content;
public class Context {
 public static final String CONNECTIVITY_SERVICE="network";
 public Object getSystemService(String name){return new android.net.ConnectivityManager();}
}''',
    'android/app/Activity': '''package android.app;
public class Activity extends android.content.Context {
 public static final int MODE_PRIVATE=0;
 public final java.util.Map<String,String> saved=new java.util.HashMap<>();
 public android.content.Context getApplicationContext(){return this;}
 public void runOnUiThread(Runnable task){new android.os.Handler().post(task);}
 public android.content.SharedPreferences getSharedPreferences(String name,int mode){return new android.content.SharedPreferences(){
  public String getString(String key,String fallback){return saved.getOrDefault(key,fallback);}
  public Editor edit(){return new Editor(){
   public Editor putString(String key,String value){saved.put(key,value);return this;}
   public Editor remove(String key){saved.remove(key);return this;} public void apply(){}
  };}
 };}
}''',
    'android/app/Dialog': '''package android.app;
public class Dialog { public void dismiss(){} }''',
    'android/util/Log': '''package android.util;
public class Log {public static int w(String tag,String message){return 0;}
 public static int w(String tag,String message,Throwable error){return 0;} }''',
    'android/os/Looper': '''package android.os;
public class Looper { public static Looper getMainLooper(){return new Looper();} }''',
    'android/os/SystemClock': '''package android.os;
public class SystemClock {public static long now; public static long elapsedRealtime(){return now;} }''',
    'android/os/Handler': '''package android.os;
public class Handler {
 public static final java.util.Queue<Runnable> tasks=new java.util.concurrent.ConcurrentLinkedQueue<>();
 private static final java.util.Map<Runnable,Long> timers=new java.util.HashMap<>();
 public Handler(){} public Handler(Looper looper){}
 public boolean post(Runnable task){tasks.add(task);return true;}
 public boolean postDelayed(Runnable task,long delay){timers.put(task,SystemClock.now+delay);return true;}
 public void removeCallbacks(Runnable task){timers.remove(task);}
 public static void drain(){
  for(java.util.Map.Entry<Runnable,Long> entry:new java.util.ArrayList<>(timers.entrySet()))
   if(entry.getValue()<=SystemClock.now){timers.remove(entry.getKey());tasks.add(entry.getKey());}
  Runnable task; int bound=1000;
  while((task=tasks.poll())!=null){if(--bound==0)throw new AssertionError("Unbounded callback loop");task.run();}
 }
}''',
    'android/net/NetworkCapabilities': '''package android.net;
public class NetworkCapabilities {public static final int NET_CAPABILITY_INTERNET=1,NET_CAPABILITY_VALIDATED=2;
 public boolean hasCapability(int value){return ConnectivityManager.online;} }''',
    'android/net/ConnectivityManager': '''package android.net;
public class ConnectivityManager {public static boolean online=true;
 public Object getActiveNetwork(){return new Object();}
 public NetworkCapabilities getNetworkCapabilities(Object network){return new NetworkCapabilities();} }''',
    'org/json/JSONObject': '''package org.json;
public class JSONObject {
 private final java.util.Map<String,Object> values=new java.util.TreeMap<>();
 public JSONObject put(String key,Object value){values.put(key,value);return this;}
 public String toString(){StringBuilder result=new StringBuilder("{");
  for(java.util.Map.Entry<String,Object> entry:values.entrySet()){
   if(result.length()>1)result.append(',');result.append('"').append(entry.getKey()).append("\\\":");
   Object value=entry.getValue();if(value instanceof String)result.append('"').append(value).append('"');else result.append(value);
  }return result.append('}').toString();}
}''',
    'com/google/android/gms/ads/AgeRestrictedTreatment': '''package com.google.android.gms.ads;
public enum AgeRestrictedTreatment {CHILD,TEEN,UNSPECIFIED}''',
    'com/google/android/gms/ads/RequestConfiguration': '''package com.google.android.gms.ads;
public class RequestConfiguration {
 public static final String MAX_AD_CONTENT_RATING_G="G",MAX_AD_CONTENT_RATING_PG="PG";
 public enum PublisherPrivacyPersonalizationState {DISABLED}
 public static class Builder {
  public Builder setMaxAdContentRating(String value){return this;}
  public Builder setAgeRestrictedTreatment(AgeRestrictedTreatment value){return this;}
  public Builder setPublisherPrivacyPersonalizationState(PublisherPrivacyPersonalizationState value){return this;}
  public RequestConfiguration build(){return new RequestConfiguration();}
 }
}''',
    'com/google/android/gms/ads/MobileAds': '''package com.google.android.gms.ads;
public class MobileAds {
 public static volatile java.util.function.Consumer<Object> initialized;
 public static void setRequestConfiguration(RequestConfiguration value){}
 public static void initialize(android.content.Context context,java.util.function.Consumer<Object> callback){initialized=callback;}
}''',
    'com/google/android/gms/ads/AdRequest': '''package com.google.android.gms.ads;
public class AdRequest {public static class Builder {public AdRequest build(){return new AdRequest();}}}''',
    'com/google/android/gms/ads/AdError': '''package com.google.android.gms.ads;
public class AdError {public int getCode(){return 3;}}''',
    'com/google/android/gms/ads/LoadAdError': '''package com.google.android.gms.ads;
public class LoadAdError extends AdError {}''',
    'com/google/android/gms/ads/FullScreenContentCallback': '''package com.google.android.gms.ads;
public class FullScreenContentCallback {
 public void onAdShowedFullScreenContent(){} public void onAdDismissedFullScreenContent(){}
 public void onAdFailedToShowFullScreenContent(AdError error){}
}''',
    'com/google/android/gms/ads/rewarded/RewardedAdLoadCallback': '''package com.google.android.gms.ads.rewarded;
public class RewardedAdLoadCallback {
 public void onAdLoaded(RewardedAd ad){} public void onAdFailedToLoad(com.google.android.gms.ads.LoadAdError error){}
}''',
    'com/google/android/gms/ads/rewarded/RewardedAd': '''package com.google.android.gms.ads.rewarded;
public class RewardedAd {
 public static RewardedAdLoadCallback loaded;public static int loads,shows;
 public com.google.android.gms.ads.FullScreenContentCallback full;
 public java.util.function.Consumer<Object> earned;
 public static void load(android.app.Activity activity,String id,com.google.android.gms.ads.AdRequest request,RewardedAdLoadCallback callback){loads++;loaded=callback;}
 public void setFullScreenContentCallback(com.google.android.gms.ads.FullScreenContentCallback callback){full=callback;}
 public void show(android.app.Activity activity,java.util.function.Consumer<Object> callback){shows++;earned=callback;full.onAdShowedFullScreenContent();}
}''',
    'com/google/android/ump/FormError': '''package com.google.android.ump;
public class FormError {public int getErrorCode(){return 3;}}''',
    'com/google/android/ump/ConsentRequestParameters': '''package com.google.android.ump;
public class ConsentRequestParameters {public static class Builder {
 public Builder setTagForUnderAgeOfConsent(boolean value){return this;}
 public ConsentRequestParameters build(){return new ConsentRequestParameters();}
}}''',
    'com/google/android/ump/ConsentInformation': '''package com.google.android.ump;
public class ConsentInformation {
 public enum PrivacyOptionsRequirementStatus {REQUIRED,NOT_REQUIRED}
 public int updates;public boolean allowed;public Runnable success;
 public java.util.function.Consumer<FormError> failure;
 public void requestConsentInfoUpdate(android.app.Activity activity,ConsentRequestParameters parameters,Runnable yes,java.util.function.Consumer<FormError> no){updates++;success=yes;failure=no;}
 public boolean canRequestAds(){return allowed;}
 public PrivacyOptionsRequirementStatus getPrivacyOptionsRequirementStatus(){return PrivacyOptionsRequirementStatus.NOT_REQUIRED;}
}''',
    'com/google/android/ump/UserMessagingPlatform': '''package com.google.android.ump;
public class UserMessagingPlatform {
 public static ConsentInformation info;public static java.util.function.Consumer<FormError> form;
 public static ConsentInformation getConsentInformation(android.app.Activity activity){return info;}
 public static void loadAndShowConsentFormIfRequired(android.app.Activity activity,java.util.function.Consumer<FormError> callback){form=callback;}
 public static void showPrivacyOptionsForm(android.app.Activity activity,java.util.function.Consumer<FormError> callback){form=callback;}
}''',
    'com/worldeditor/structureworld/AgeEntryDialog': '''package com.worldeditor.structureworld;
final class AgeEntryDialog {
 static java.util.function.Consumer<AdAgeGroup> chosen;static Runnable dismissed;
 static android.app.Dialog show(android.app.Activity activity,java.util.function.Consumer<AdAgeGroup> yes,Runnable done){chosen=yes;dismissed=done;return new android.app.Dialog();}
}''',
    'com/worldeditor/structureworld/BuildConfig': '''package com.worldeditor.structureworld;
final class BuildConfig {static final String COIN_REWARDED_ID="test";}''',
    'com/worldeditor/structureworld/CoinRewardJournal': '''package com.worldeditor.structureworld;
final class CoinRewardJournal implements CoinRewardRecovery.Journal {
 private String value="";CoinRewardJournal(android.content.Context context){}
 public Object lock(){return this;} public String read(){return value;}
 public void write(String receipt){value=receipt;} public void clear(){value="";}
}''',
}

test = '''package com.worldeditor.structureworld;
import android.app.Activity;
import android.os.Handler;
import android.os.SystemClock;
import com.google.android.ump.*;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.rewarded.*;

public final class NativeAdsLifecycleTest {
 static void check(boolean value,String why){if(!value)throw new AssertionError(why);}
 interface Condition {boolean get() throws Exception;}
 static void until(Condition condition) throws Exception {
  for(int n=0;n<2000;n++){Handler.drain();if(condition.get())return;Thread.sleep(2);}
  throw new AssertionError("Callback did not complete");
 }
 static final class Fixture implements AutoCloseable {
  final Activity activity=new Activity();final AdConsentManager consent;
  final CoinWallet wallet;final CoinRewardController coins;
  final java.util.concurrent.atomic.AtomicInteger coinChanges=new java.util.concurrent.atomic.AtomicInteger();
  Fixture(String group) throws Exception {
   SystemClock.now=0;android.net.ConnectivityManager.online=true;
   MobileAds.initialized=null;RewardedAd.loaded=null;RewardedAd.loads=0;RewardedAd.shows=0;
   UserMessagingPlatform.info=new ConsentInformation();UserMessagingPlatform.form=null;
   activity.saved.put("age_group",group);
   consent=new AdConsentManager(activity,()->{});
   wallet=new CoinWallet(new CoinWallet.Storage(){CoinWallet.State value;
    public Object lock(){return this;}public CoinWallet.State read(){return value;}
    public boolean write(CoinWallet.State next){value=next;return true;}
   });
   coins=new CoinRewardController(activity,wallet,consent,()->coinChanges.incrementAndGet(),value->{});
   // Drain initial receipt recovery before testing an independent ad request.
   until(()->coinChanges.get()>=2);
   consent.setForeground(true);consent.onMainDocumentReady();
   coins.setForeground(true);coins.setStoreOpen(true);
  }
  void click(String id) throws Exception {wallet.claimFreeCoins();coins.requestShow(id);Handler.drain();}
  void ready() throws Exception {
   UserMessagingPlatform.info.allowed=true;UserMessagingPlatform.info.success.run();
   check(UserMessagingPlatform.form!=null,"Consent form step was skipped");
   UserMessagingPlatform.form.accept(null);
   until(()->MobileAds.initialized!=null);
   MobileAds.initialized.accept(new Object());
   until(()->consent.ready());
  }
  public void close(){coins.close();consent.close();Handler.drain();}
 }
 public static void main(String[] args) throws Exception {
  try(Fixture f=new Fixture("unknown")){
   check(f.consent.status().contains("\\\"ageEntryOpen\\\":true"),"Native age phase is missing");
   AgeEntryDialog.chosen.accept(AdAgeGroup.TEEN);
   check(UserMessagingPlatform.info.updates==0,"Consent started before age dialog dismissal");
   AgeEntryDialog.dismissed.run();
   check(UserMessagingPlatform.info.updates==1,"Consent never restarted after deferred OnDismiss");
   check(f.consent.status().contains("\\\"ageEntryOpen\\\":false"),"Age phase was not cleared");
   f.click("waiting");
   check(f.coins.status().contains("\\\"adRequested\\\":true"),"An online explicit request was discarded before consent became ready");
   check(UserMessagingPlatform.info.updates==1,"A pending consent update was duplicated");
   f.ready();until(()->RewardedAd.loaded!=null);
   RewardedAd ad=new RewardedAd();RewardedAd.loaded.onAdLoaded(ad);
   check(RewardedAd.shows==1,"Ready ad did not show once for the explicit click");
   check(f.wallet.state().balance==20,"Base coins changed while loading");
   ad.earned.accept(new Object());ad.earned.accept(new Object());
   until(()->f.wallet.state().balance==30);
   ad.full.onAdDismissedFullScreenContent();Handler.drain();
   check(RewardedAd.shows==1,"Dismissal auto-showed another ad");
  }
  try(Fixture f=new Fixture("adult")){
   UserMessagingPlatform.info.failure.accept(new FormError());
   f.click("retry");
   check(UserMessagingPlatform.info.updates==2,"Explicit coin click did not retry failed privacy setup");
   check(f.coins.status().contains("\\\"adRequested\\\":true"),"Retry intent was lost");
   UserMessagingPlatform.info.failure.accept(new FormError());Handler.drain();
   check(UserMessagingPlatform.info.updates==2,"Setup failure caused an automatic retry loop");
   check(f.coins.status().contains("code 3"),"Setup failure was hidden from the user");
   check(f.coins.status().contains("\\\"adRequested\\\":false"),"Failed request remained locked");
   check(RewardedAd.loads==0,"An ad bypassed privacy readiness");
  }
  for(String cancel:new String[]{"close","background","timeout"}){
   try(Fixture f=new Fixture("adult")){
    f.click("cancel");
    if(cancel.equals("close"))f.coins.setStoreOpen(false);
    if(cancel.equals("background"))f.coins.setForeground(false);
    if(cancel.equals("timeout")){SystemClock.now=30001;Handler.drain();}
    f.ready();Handler.drain();
    if(RewardedAd.loaded!=null)RewardedAd.loaded.onAdLoaded(new RewardedAd());
    check(RewardedAd.shows==0,"Cancelled "+cancel+" intent revived after privacy/SDK readiness");
    check(f.wallet.state().balance==20,"Cancellation altered the base credit");
   }
  }
  try(Fixture f=new Fixture("adult")){
   f.ready();until(()->RewardedAd.loaded!=null);f.click("privacy-change");
   check(f.coins.status().contains("\\\"adRequested\\\":true"),"Loading request was not pending before the age change");
   RewardedAdLoadCallback oldLoad=RewardedAd.loaded;
   f.consent.chooseAgeGroup();AgeEntryDialog.chosen.accept(AdAgeGroup.TEEN);AgeEntryDialog.dismissed.run();
   f.ready();oldLoad.onAdLoaded(new RewardedAd());Handler.drain();
   check(RewardedAd.shows==0,"A prior age's request revived after an explicit privacy change");
  }
  try(Fixture f=new Fixture("adult")){
   f.ready();until(()->RewardedAd.loaded!=null);f.click("no-fill");
   RewardedAd.loaded.onAdFailedToLoad(new com.google.android.gms.ads.LoadAdError());
   check(f.coins.status().contains("\\\"adRequested\\\":false"),"No-fill did not release pending request");
   check(f.wallet.state().balance==20,"No-fill altered the base credit");
  }
  for(AdAgeGroup group:new AdAgeGroup[]{AdAgeGroup.OFF,AdAgeGroup.UNDER_13}){
   try(Fixture f=new Fixture("unknown")){
    AgeEntryDialog.chosen.accept(group);AgeEntryDialog.dismissed.run();
    check(UserMessagingPlatform.info.updates==0&&!f.consent.ready(),"Ineligible age started ads");
   }
  }
  System.out.println("Native lifecycle: deferred age dismissal resumes consent; explicit requests wait through privacy/SDK readiness; one earned bonus; bounded retry/error reporting; close/background/timeout/privacy cancellation and age gates passed.");
 }
}
'''

with TemporaryDirectory(prefix='structureworld-ads-lifecycle-') as directory:
    stage = Path(directory)
    sources = []
    for name, source in stubs.items():
        path = stage / (name + '.java')
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(source)
        sources.append(path)
    main = stage / 'com/worldeditor/structureworld/NativeAdsLifecycleTest.java'
    main.write_text(test)
    sources.append(main)
    sources += [native / (name + '.java') for name in (
        'AdAgeGroup', 'AdConsentSession', 'AdConsentManager', 'CoinWallet',
        'CoinRewardRecovery', 'CoinRewardTicket', 'CoinAdRequest', 'CoinRewardController')]
    subprocess.run([str(jdk / 'bin/javac'), '--release', '8', '-proc:none', '-d', str(stage),
                    *map(str, sources)], check=True)
    subprocess.run([str(jdk / 'bin/java'), '-cp', str(stage),
                    'com.worldeditor.structureworld.NativeAdsLifecycleTest'], check=True, timeout=45)
