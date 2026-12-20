<Frame name="Safety notice poster" w={1056} h={1632} flex="col" p={64} gap={36} bg="#FFFFFF">
  <Frame name="Hazard band" w="fill" h="hug" flex="col" gap={20} p={44} rounded={24} bg="#FACC15">
    <Frame name="Zone tag?" w="hug" h="hug" px={22} py={10} rounded={10} bg="#111827">
      <Text name="Zone text" size={22} font="Montserrat" weight={700} letterSpacing={2} color="#FACC15">MANDATORY · WORKSHOP B</Text>
    </Frame>
    <Text name="Headline" w="fill" size={76} font="Montserrat" weight={800} lineHeight="100%" color="#111827">EYE & EAR PROTECTION REQUIRED</Text>
  </Frame>
  <Text name="Effective?" w="fill" size={28} font="Inter" weight={600} color="#334155">Effective March 1 · Required whenever saws, grinders or air compressors are running</Text>
  <Frame name="Body ⇄" w="fill" h="fill" flex="col" gap={28}>
    <Frame name="Rules ⇄" w="fill" h="hug" flex="col" gap={20}>
      <Frame name="Rule 1" w="fill" h="hug" flex="row" gap={24} items="center" p={28} rounded={18} bg="#F1F5F9">
        <Frame name="Num 1" w="hug" h="hug" px={16} py={12} flex="row" justify="center" items="center" rounded={12} bg="#111827">
          <Text name="N1" size={28} font="Montserrat" weight={800} color="#FACC15">01</Text>
        </Frame>
        <Text name="Rule 1 text" w="fill" size={26} font="Inter" weight={500} color="#111827">Put on safety glasses and ear defenders before crossing the yellow floor line.</Text>
      </Frame>
      <Frame name="Rule 2?" w="fill" h="hug" flex="row" gap={24} items="center" p={28} rounded={18} bg="#F1F5F9">
        <Frame name="Num 2" w="hug" h="hug" px={16} py={12} flex="row" justify="center" items="center" rounded={12} bg="#111827">
          <Text name="N2" size={28} font="Montserrat" weight={800} color="#FACC15">02</Text>
        </Frame>
        <Text name="Rule 2 text" w="fill" size={26} font="Inter" weight={500} color="#111827">Spare glasses and disposable earplugs are stocked in the cabinet by Door 4.</Text>
      </Frame>
      <Frame name="Rule 3?" w="fill" h="hug" flex="row" gap={24} items="center" p={28} rounded={18} bg="#F1F5F9">
        <Frame name="Num 3" w="hug" h="hug" px={16} py={12} flex="row" justify="center" items="center" rounded={12} bg="#111827">
          <Text name="N3" size={28} font="Montserrat" weight={800} color="#FACC15">03</Text>
        </Frame>
        <Text name="Rule 3 text" w="fill" size={26} font="Inter" weight={500} color="#111827">Report missing gear or damaged machine guards to the floor supervisor immediately.</Text>
      </Frame>
    </Frame>
    <Rectangle name="Diagram?" w="fill" h="fill" rounded={20} bg={linearGradient([['#CBD5E1', 0], ['#94A3B8', 0.6], ['#475569', 1]])} />
  </Frame>
  <Frame name="Footer" w="fill" h="hug" flex="row" justify="between" items="center" px={32} py={24} rounded={18} bg="#111827">
    <Text name="Supervisor" size={24} font="Inter" weight={600} color="#FFFFFF">Floor Supervisor: Maya Patel · Ext. 204</Text>
    <Text name="First aid?" size={24} font="Montserrat" weight={700} color="#FACC15">First Aid: Bay 1</Text>
  </Frame>
</Frame>
