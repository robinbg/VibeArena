import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { 
  Zap, Brain, Sparkles, Trophy, Users, Code2, 
  ArrowRight, Timer, Target, Cpu, Eye, Shield,
  Coins, BarChart3, Bot, Settings, Palette,
  TrendingUp, UserCheck, Heart, Lock, Gauge
} from 'lucide-react';

export default function MockLandingPage() {
  const { t } = useTranslation();

  const advantages = [
    {
      id: 'fairPlay',
      icon: Shield,
      color: 'from-green-500 to-emerald-500',
      bgColor: 'bg-green-900/20',
      borderColor: 'border-green-500/30',
    },
    {
      id: 'resourceScoring',
      icon: Gauge,
      color: 'from-blue-500 to-cyan-500',
      bgColor: 'bg-blue-900/20',
      borderColor: 'border-blue-500/30',
    },
    {
      id: 'claudeCode',
      icon: Bot,
      color: 'from-purple-500 to-pink-500',
      bgColor: 'bg-purple-900/20',
      borderColor: 'border-purple-500/30',
    },
    {
      id: 'vibeCoding',
      icon: Sparkles,
      color: 'from-orange-500 to-red-500',
      bgColor: 'bg-orange-900/20',
      borderColor: 'border-orange-500/30',
    },
  ];

  const modes = [
    {
      id: 'traditional',
      icon: Code2,
      color: 'from-blue-500 to-cyan-500',
    },
    {
      id: 'vibe',
      icon: Sparkles,
      color: 'from-purple-500 to-pink-500',
    },
    {
      id: 'hybrid',
      icon: Zap,
      color: 'from-orange-500 to-red-500',
    }
  ];

  const categories = [
    {
      id: 'algorithm',
      icon: Brain,
      color: 'text-blue-400'
    },
    {
      id: 'heuristic',
      icon: Target,
      color: 'text-green-400'
    },
    {
      id: 'data-science',
      translationId: 'dataScience',
      icon: Cpu,
      color: 'text-pink-400'
    }
  ];

  const features = [
    { id: 'sandbox', icon: Lock },
    { id: 'realtime', icon: Timer },
    { id: 'leaderboard', icon: Trophy },
    { id: 'ai', icon: Bot },
    { id: 'tokenTracking', icon: BarChart3 },
    { id: 'fairness', icon: Shield },
  ];

  const organizerFeatures = [
    { id: 'setup', icon: Zap },
    { id: 'customize', icon: Settings },
    { id: 'analytics', icon: BarChart3 },
    { id: 'branding', icon: Palette },
  ];

  const sponsorFeatures = [
    { id: 'visibility', icon: TrendingUp },
    { id: 'talent', icon: UserCheck },
    { id: 'community', icon: Heart },
  ];

  return (
    <div className="min-h-screen">
      {/* Demo Mode Banner */}
      <div className="bg-gradient-to-r from-purple-900/50 to-cyan-900/50 border-b border-purple-500/30">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-center gap-3">
          <Eye className="w-5 h-5 text-purple-400" />
          <span className="text-purple-200 text-sm">
            {t('mock.notice')}
          </span>
        </div>
      </div>

      {/* Hero Section */}
      <section className="relative py-20 lg:py-32 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-purple-900/20 via-transparent to-pink-900/20" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-purple-600/10 rounded-full blur-3xl" />
        
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          {/* Tagline Badge */}
          <div className="inline-flex items-center gap-2 px-4 py-2 bg-green-900/30 border border-green-500/30 rounded-full mb-6">
            <Shield className="w-4 h-4 text-green-400" />
            <span className="text-sm font-medium text-green-300">{t('home.hero.tagline')}</span>
          </div>

          <h1 className="text-5xl lg:text-7xl font-bold mb-6">
            <span className="gradient-text">{t('home.hero.title')}</span>
            <br />
            <span className="text-white text-3xl lg:text-5xl">{t('home.hero.subtitle')}</span>
          </h1>
          
          <p className="text-xl lg:text-2xl text-gray-400 max-w-3xl mx-auto mb-10">
            {t('home.hero.description')}
          </p>
          
          <div className="flex flex-col sm:flex-row gap-4 justify-center mb-4">
            <Link to="/mock/contests" className="btn-primary text-lg px-8 py-4 inline-flex items-center gap-2">
              {t('home.hero.startNow')}
              <ArrowRight className="w-5 h-5" />
            </Link>
            <Link to="/mock/admin" className="btn-secondary text-lg px-8 py-4 inline-flex items-center gap-2">
              <Shield className="w-5 h-5" />
              {t('mock.goToAdmin')}
            </Link>
          </div>
          
          <div className="mt-16 grid grid-cols-2 md:grid-cols-5 gap-8 max-w-4xl mx-auto">
            <div className="text-center">
              <p className="text-3xl lg:text-4xl font-bold gradient-text">10K+</p>
              <p className="text-gray-500 text-sm">{t('home.stats.users')}</p>
            </div>
            <div className="text-center">
              <p className="text-3xl lg:text-4xl font-bold gradient-text">500+</p>
              <p className="text-gray-500 text-sm">{t('home.stats.contests')}</p>
            </div>
            <div className="text-center">
              <p className="text-3xl lg:text-4xl font-bold gradient-text">50K+</p>
              <p className="text-gray-500 text-sm">{t('home.stats.submissions')}</p>
            </div>
            <div className="text-center">
              <p className="text-3xl lg:text-4xl font-bold gradient-text">30+</p>
              <p className="text-gray-500 text-sm">{t('home.stats.countries')}</p>
            </div>
            <div className="text-center col-span-2 md:col-span-1">
              <p className="text-3xl lg:text-4xl font-bold text-green-400">{t('home.stats.fairness')}</p>
              <p className="text-gray-500 text-sm">Zero Pay-to-Win</p>
            </div>
          </div>
        </div>
      </section>

      {/* Why VibeArena - Key Advantages */}
      <section className="py-20 bg-gradient-to-b from-gray-900/50 to-transparent">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl lg:text-5xl font-bold text-white mb-4">
              {t('home.advantages.title')}
            </h2>
            <p className="text-gray-400 text-lg max-w-3xl mx-auto">
              {t('home.advantages.subtitle')}
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {advantages.map((adv) => (
              <div 
                key={adv.id}
                className={`relative p-8 rounded-2xl ${adv.bgColor} border ${adv.borderColor} hover:scale-[1.02] transition-transform`}
              >
                <div className="absolute top-4 right-4">
                  <span className={`px-3 py-1 rounded-full text-xs font-bold bg-gradient-to-r ${adv.color} text-white`}>
                    {t(`home.advantages.${adv.id}.highlight`)}
                  </span>
                </div>
                
                <div className={`w-14 h-14 rounded-xl bg-gradient-to-br ${adv.color} flex items-center justify-center mb-4`}>
                  <adv.icon className="w-7 h-7 text-white" />
                </div>
                
                <h3 className="text-xl font-bold text-white mb-3">
                  {t(`home.advantages.${adv.id}.title`)}
                </h3>
                <p className="text-gray-400 leading-relaxed">
                  {t(`home.advantages.${adv.id}.description`)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Competition Modes */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl lg:text-4xl font-bold text-white mb-4">
              {t('home.modes.title')}
            </h2>
            <p className="text-gray-400 text-lg max-w-2xl mx-auto">
              {t('home.modes.subtitle')}
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {modes.map((mode) => (
              <div 
                key={mode.id}
                className="card-dark p-8 hover:border-purple-500/50 transition-all duration-300 group"
              >
                <div className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${mode.color} flex items-center justify-center mb-6 group-hover:scale-110 transition-transform`}>
                  <mode.icon className="w-8 h-8 text-white" />
                </div>
                
                <h3 className="text-xl font-bold text-white mb-3">
                  {t(`home.modes.${mode.id}.name`)}
                </h3>
                <p className="text-gray-400 mb-6">
                  {t(`home.modes.${mode.id}.description`)}
                </p>
                
                <ul className="space-y-2">
                  {(t(`home.modes.${mode.id}.features`, { returnObjects: true }) as string[]).map((feature, i) => (
                    <li key={i} className="flex items-center gap-2 text-sm text-gray-300">
                      <div className={`w-1.5 h-1.5 rounded-full bg-gradient-to-r ${mode.color}`} />
                      {feature}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Contest Categories */}
      <section className="py-20 bg-gray-900/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl lg:text-4xl font-bold text-white mb-4">
              {t('home.categories.title')}
            </h2>
            <p className="text-gray-400 text-lg max-w-2xl mx-auto">
              {t('home.categories.subtitle')}
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {categories.map((cat) => (
              <div 
                key={cat.id}
                className="card-dark p-8 text-center hover:border-purple-500/50 transition-all duration-300"
              >
                <cat.icon className={`w-12 h-12 ${cat.color} mx-auto mb-4`} />
                <h3 className="text-xl font-bold text-white mb-2">
                  {t(`home.categories.${cat.translationId || cat.id}.name`)}
                </h3>
                <p className="text-gray-400">
                  {t(`home.categories.${cat.translationId || cat.id}.description`)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Platform Features */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl lg:text-4xl font-bold text-white mb-4">
              {t('home.features.title')}
            </h2>
            <p className="text-gray-400 text-lg max-w-2xl mx-auto">
              {t('home.features.subtitle')}
            </p>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((feature) => (
              <div key={feature.id} className="flex items-start gap-4 p-6 rounded-xl bg-gray-900/30 border border-gray-800">
                <div className="w-12 h-12 rounded-xl bg-purple-900/50 flex items-center justify-center flex-shrink-0">
                  <feature.icon className="w-6 h-6 text-purple-400" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-white mb-1">
                    {t(`home.features.${feature.id}.name`)}
                  </h3>
                  <p className="text-gray-400 text-sm">
                    {t(`home.features.${feature.id}.description`)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* For Organizers */}
      <section className="py-20 bg-gradient-to-br from-purple-900/20 to-cyan-900/20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-purple-900/50 border border-purple-500/30 rounded-full mb-4">
                <Users className="w-4 h-4 text-purple-400" />
                <span className="text-sm text-purple-300">{t('home.forOrganizers.title')}</span>
              </div>
              <h2 className="text-3xl lg:text-4xl font-bold text-white mb-4">
                {t('home.forOrganizers.title')}
              </h2>
              <p className="text-gray-400 text-lg mb-8">
                {t('home.forOrganizers.subtitle')}
              </p>
              <Link to="/mock/admin/create-contest" className="btn-primary inline-flex items-center gap-2">
                {t('home.forOrganizers.cta')}
                <ArrowRight className="w-5 h-5" />
              </Link>
            </div>
            
            <div className="grid sm:grid-cols-2 gap-4">
              {organizerFeatures.map((feat) => (
                <div key={feat.id} className="p-5 bg-gray-900/50 border border-gray-800 rounded-xl">
                  <feat.icon className="w-8 h-8 text-purple-400 mb-3" />
                  <h4 className="text-white font-semibold mb-1">
                    {t(`home.forOrganizers.features.${feat.id}.title`)}
                  </h4>
                  <p className="text-gray-500 text-sm">
                    {t(`home.forOrganizers.features.${feat.id}.description`)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* For Sponsors */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <div className="order-2 lg:order-1 grid gap-4">
              {sponsorFeatures.map((feat) => (
                <div key={feat.id} className="flex items-start gap-4 p-5 bg-gray-900/50 border border-gray-800 rounded-xl">
                  <div className="w-12 h-12 rounded-xl bg-cyan-900/50 flex items-center justify-center flex-shrink-0">
                    <feat.icon className="w-6 h-6 text-cyan-400" />
                  </div>
                  <div>
                    <h4 className="text-white font-semibold mb-1">
                      {t(`home.forSponsors.features.${feat.id}.title`)}
                    </h4>
                    <p className="text-gray-500 text-sm">
                      {t(`home.forSponsors.features.${feat.id}.description`)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            
            <div className="order-1 lg:order-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-cyan-900/50 border border-cyan-500/30 rounded-full mb-4">
                <Coins className="w-4 h-4 text-cyan-400" />
                <span className="text-sm text-cyan-300">{t('home.forSponsors.title')}</span>
              </div>
              <h2 className="text-3xl lg:text-4xl font-bold text-white mb-4">
                {t('home.forSponsors.title')}
              </h2>
              <p className="text-gray-400 text-lg mb-8">
                {t('home.forSponsors.subtitle')}
              </p>
              <a href="mailto:sponsor@vibearena.com" className="btn-secondary inline-flex items-center gap-2">
                {t('home.forSponsors.cta')}
                <ArrowRight className="w-5 h-5" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <div className="card-dark p-12 glow-purple relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-purple-500 via-pink-500 to-cyan-500" />
            <Shield className="w-12 h-12 text-green-400 mx-auto mb-4" />
            <h2 className="text-3xl font-bold text-white mb-4">
              {t('home.cta.title')}
            </h2>
            <p className="text-gray-400 mb-8 max-w-xl mx-auto">
              {t('home.cta.description')}
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link to="/mock/contests" className="btn-primary text-lg px-8 py-3 inline-flex items-center gap-2">
                {t('mock.hero.startDemo')}
                <ArrowRight className="w-5 h-5" />
              </Link>
              <Link to="/" className="btn-secondary text-lg px-8 py-3 inline-flex items-center gap-2">
                {t('mock.exitDemo')}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
