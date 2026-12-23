<Frame name="Comparison slide" w={1920} h={1080} flex="col" p={80} gap={40} bg="#F1F5F9">
  <Frame name="Header" w="fill" h="hug" flex="col" gap={10}>
    <Text name="Title" w="fill" size={64} font="Montserrat" weight={800} lineHeight="104%" color="#0F172A">Compare Our Plans</Text>
    <Text name="Offer" w="fill" size={26} font="Inter" weight={600} color="#1E3A8A">Annual billing in USD · Save up to 20% at cedarworks.example/pricing</Text>
  </Frame>
  <Frame name="Plans ⇄" w="fill" h="fill" flex="row" gap={36} items="stretch">
    <Frame name="Starter plan" w="fill" h="fill" flex="col" p={44} gap={24} rounded={24} bg="#FFFFFF">
      <Frame name="Starter head" w="fill" h="hug" flex="row" justify="between" items="center" gap={16}>
        <Text name="Starter name" size={40} font="Montserrat" weight={800} color="#0F172A">Starter</Text>
        <Frame name="Starter tag?" w="hug" h="hug" px={18} py={8} rounded={999} bg="#E2E8F0">
          <Text name="Starter tag text" size={20} font="Inter" weight={700} color="#1E293B">Solo creators</Text>
        </Frame>
      </Frame>
      <Text name="Starter price" w="fill" size={48} font="Montserrat" weight={800} color="#1E3A8A">From $12 / month</Text>
      <Rectangle name="Starter rule?" w="fill" h={2} bg="#E2E8F0" />
      <Frame name="Starter features" w="fill" h="fill" flex="col" gap={22} justify="center">
        <Text name="Starter feat 1" w="fill" size={28} font="Inter" weight={500} color="#1E293B">Up to 15 active design projects</Text>
        <Text name="Starter feat 2" w="fill" size={28} font="Inter" weight={500} color="#1E293B">PNG, JPG, and print-ready PDF exports</Text>
        <Text name="Starter feat 3" w="fill" size={28} font="Inter" weight={500} color="#1E293B">Email support within 24 hours</Text>
      </Frame>
      <Text name="Starter note?" w="fill" size={22} font="Inter" weight={400} color="#475569">Built for solo projects and independent client work.</Text>
    </Frame>
    <Frame name="Studio plan" w="fill" h="fill" flex="col" p={44} gap={24} rounded={24} bg="#1E3A8A">
      <Frame name="Studio head" w="fill" h="hug" flex="row" justify="between" items="center" gap={16}>
        <Text name="Studio name" size={40} font="Montserrat" weight={800} color="#FFFFFF">Studio</Text>
        <Frame name="Studio tag?" w="hug" h="hug" px={18} py={8} rounded={999} bg="#FACC15">
          <Text name="Studio tag text" size={20} font="Inter" weight={700} color="#1E3A8A">Most popular</Text>
        </Frame>
      </Frame>
      <Text name="Studio price" w="fill" size={48} font="Montserrat" weight={800} color="#FACC15">From $29 / month</Text>
      <Rectangle name="Studio rule?" w="fill" h={2} bg="#3B82F6" />
      <Frame name="Studio features" w="fill" h="fill" flex="col" gap={22} justify="center">
        <Text name="Studio feat 1" w="fill" size={28} font="Inter" weight={500} color="#F8FAFC">Unlimited projects and shared folders</Text>
        <Text name="Studio feat 2" w="fill" size={28} font="Inter" weight={500} color="#F8FAFC">Brand kits, custom fonts, and SVG export</Text>
        <Text name="Studio feat 3" w="fill" size={28} font="Inter" weight={500} color="#F8FAFC">Priority live chat and team onboarding</Text>
      </Frame>
      <Text name="Studio note?" w="fill" size={22} font="Inter" weight={400} color="#DBEAFE">Built for teams sharing layouts, comments, and reviews.</Text>
    </Frame>
  </Frame>
  <Text name="Footnote?" w="fill" size={22} font="Inter" weight={400} color="#475569">Full feature comparison and team seats in appendix</Text>
</Frame>
