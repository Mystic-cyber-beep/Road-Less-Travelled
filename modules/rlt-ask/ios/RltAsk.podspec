# The listening part is only in an app made with EXPO_PUBLIC_ASK=1 (the same rule as plugins/withAsk.js). Otherwise an empty one is built, which
# names neither the microphone nor speech: Apple refuses an app that mentions them without saying why.
on = ENV['EXPO_PUBLIC_ASK'] == '1' && ENV['EXPO_PUBLIC_NAVIGATION'] == '1' && ENV['EXPO_PUBLIC_STORE'] != '1'

Pod::Spec.new do |s|
  s.name           = 'RltAsk'
  s.version        = '1.0.0'
  s.summary        = 'Hears one question after a press'
  s.description    = s.summary
  s.license        = 'Proprietary'
  s.author         = 'Road Less Travelled'
  s.homepage       = 'https://roadlesstravelled.app'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = on ? 'on/*.swift' : 'off/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
