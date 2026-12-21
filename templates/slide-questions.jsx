<Frame name="Questions slide" w={1920} h={1080} flex="col" px={100} py={52} gap={24} bg="#FFCEE1">
  <Text name="Session" w="fill" size={40} font="Poppins" weight={600} color="#47204B">First-time renters’ clinic · Leeds · 6 May 2027</Text>
  <Frame name="Conversation" w="fill" h="fill" flex="col" gap={28} justify="center">
    <Frame name="Prompt" w="fill" h="hug" flex="col" items="start">
      <Frame name="Question bubble" w="hug" h="hug" flex="col" px={68} py={40} roundedTL={120} roundedTR={120} roundedBR={120} roundedBL={8} bg="#47204B">
        <Text name="Question" size={136} font="Poppins" weight={700} lineHeight="115%" color="#FFF6FA">Questions?</Text>
      </Frame>
    </Frame>
    <Frame name="Reply" w="fill" h="hug" flex="col" pl={380}>
      <Frame name="Answer bubble" w="fill" h="hug" flex="col" px={60} py={28} roundedTL={100} roundedTR={100} roundedBR={8} roundedBL={100} bg="#FFF6FA">
        <Text name="Invitation" w="fill" textAlign="center" size={76} font="Caveat" weight={700} color="#47204B">Raise a hand or use the chat.</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Follow up" w="fill" h="hug" flex="row" items="center" gap={32}>
    <Text name="Contact" w="fill" size={42} font="Poppins" weight={600} color="#47204B">Ask Jo Patel in private at jo@rentdesk.example</Text>
    <Frame name="Typing decoration?" w="hug" h="hug" flex="row" gap={16}>
      <Ellipse name="First dot" w={30} h={30} bg="#CB78A2" />
      <Ellipse name="Second dot" w={30} h={30} bg="#9D477B" />
      <Ellipse name="Third dot" w={30} h={30} bg="#47204B" />
    </Frame>
  </Frame>
</Frame>
