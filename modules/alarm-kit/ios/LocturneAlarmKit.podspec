Pod::Spec.new do |s|
  s.name           = 'LocturneAlarmKit'
  s.version        = '1.0.0'
  s.summary        = 'The morning alarm (AlarmKit, iOS 26+), rung at the morning start.'
  s.author         = 'Locturne'
  s.homepage       = 'https://github.com/llyons151/locturne'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # Weak: the app runs from iOS 17.4, and AlarmKit only exists from 26.
  s.weak_frameworks = 'AlarmKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,swift}"
end
